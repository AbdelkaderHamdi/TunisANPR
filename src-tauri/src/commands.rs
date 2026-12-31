use crate::db::{normalize_plate, Database};
use crate::models::{
    ApproveEntryInput, BarrierResult, CvSettings, CvSettingsInput, ExportResult, LogFilters, SystemStatus, VehicleRecord,
    VehicleUpsertInput,
};
use chrono::Local;
use std::fs::{self, OpenOptions};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub db: Database,
    /// Becomes true only after the Python worker reports an active camera stream.
    pub camera_connected: AtomicBool,
    /// Enabled by default so first launch is usable without a physical camera.
    pub simulation_mode: AtomicBool,
    pub cv_process: Mutex<Option<Child>>,
}

impl AppState {
    pub fn new(db: Database) -> Self {
        Self {
            db,
            camera_connected: AtomicBool::new(false),
            simulation_mode: AtomicBool::new(true),
            cv_process: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub fn lookup_plate(plate: String, state: State<'_, AppState>) -> Result<Option<VehicleRecord>, String> {
    state.db.lookup_plate(&normalize_plate(&plate))
}

#[tauri::command]
pub fn approve_entry(
    payload: ApproveEntryInput,
    state: State<'_, AppState>,
) -> Result<crate::models::AccessLog, String> {
    state.db.approve_entry(&payload)
}

#[tauri::command]
pub fn get_logs(
    search: Option<String>,
    direction: Option<String>,
    from_date: Option<String>,
    to_date: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<crate::models::AccessLog>, String> {
    let filters = LogFilters {
        search,
        direction,
        from_date,
        to_date,
    };
    state
        .db
        .get_logs(&filters, limit.unwrap_or(100).clamp(1, 1000), offset.unwrap_or(0))
}

#[tauri::command]
pub fn export_logs_csv(
    search: Option<String>,
    direction: Option<String>,
    from_date: Option<String>,
    to_date: Option<String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ExportResult, String> {
    let filters = LogFilters {
        search,
        direction,
        from_date,
        to_date,
    };
    let logs = state.db.get_logs(&filters, 100_000, 0)?;

    let mut csv = String::from("\u{feff}id,plate,driver_name,company,phone,purpose,direction,confidence,gate_name,plate_image_path,created_at\r\n");
    for log in &logs {
        let fields = [
            log.id.to_string(),
            log.plate.clone(),
            log.driver_name.clone(),
            log.company.clone(),
            log.phone.clone(),
            log.purpose.clone(),
            log.direction.clone(),
            log.confidence.map(|value| value.to_string()).unwrap_or_default(),
            log.gate_name.clone(),
            log.plate_image_path.clone().unwrap_or_default(),
            log.created_at.clone(),
        ];
        csv.push_str(
            &fields
                .iter()
                .map(|field| csv_escape(field))
                .collect::<Vec<_>>()
                .join(","),
        );
        csv.push_str("\r\n");
    }

    let export_dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Cannot resolve app data directory: {error}"))?
        .join("exports");
    fs::create_dir_all(&export_dir)
        .map_err(|error| format!("Cannot create CSV export directory: {error}"))?;

    let file_name = format!("tunis-anpr-logs-{}.csv", Local::now().format("%Y%m%d-%H%M%S"));
    let export_path = export_dir.join(file_name);
    fs::write(&export_path, csv.as_bytes())
        .map_err(|error| format!("Cannot write CSV export: {error}"))?;

    Ok(ExportResult {
        path: export_path.to_string_lossy().into_owned(),
        rows_exported: logs.len(),
    })
}

#[tauri::command]
pub fn get_system_status(state: State<'_, AppState>) -> SystemStatus {
    SystemStatus {
        database_connected: state.db.healthcheck().is_ok(),
        camera_connected: state.camera_connected.load(Ordering::Relaxed),
        simulation_mode: state.simulation_mode.load(Ordering::Relaxed),
        database_path: state.db.path().to_string_lossy().into_owned(),
    }
}


#[tauri::command]
pub fn report_cv_status(
    camera_connected: bool,
    simulation_mode: bool,
    state: State<'_, AppState>,
) {
    state.camera_connected.store(camera_connected, Ordering::Relaxed);
    state.simulation_mode.store(simulation_mode, Ordering::Relaxed);
}

#[tauri::command]
pub fn trigger_gate_barrier(direction: String) -> Result<BarrierResult, String> {
    let direction = direction.trim().to_ascii_uppercase();
    if direction != "IN" && direction != "OUT" {
        return Err("Barrier direction must be IN or OUT".to_owned());
    }

    // Hardware integration point: replace this simulation acknowledgement with
    // the configured serial, relay, or authenticated HTTP controller adapter.
    Ok(BarrierResult {
        accepted: true,
        physical: false,
        mode: "SIMULATION".to_owned(),
        message: format!(
            "{direction} barrier request accepted in simulation mode; no physical controller is connected."
        ),
    })
}

#[tauri::command]
pub fn get_registry(
    search: Option<String>,
    status: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<VehicleRecord>, String> {
    state.db.get_registry(search.as_deref(), status.as_deref())
}

#[tauri::command]
pub fn upsert_vehicle(
    payload: VehicleUpsertInput,
    state: State<'_, AppState>,
) -> Result<VehicleRecord, String> {
    state.db.upsert_vehicle(&payload)
}

#[tauri::command]
pub fn delete_vehicle(plate: String, state: State<'_, AppState>) -> Result<bool, String> {
    state.db.delete_vehicle(&plate)
}

fn csv_escape(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}


#[tauri::command]
pub fn save_plate_snapshot(
    image_b64: String,
    plate: String,
    app: AppHandle,
) -> Result<String, String> {
    if image_b64.len() > 8 * 1024 * 1024 {
        return Err("Plate snapshot exceeds the 8 MB IPC limit".to_owned());
    }
    let bytes = BASE64.decode(image_b64.trim())
        .map_err(|error| format!("Invalid plate image data: {error}"))?;
    if bytes.len() < 3 || bytes.len() > 6 * 1024 * 1024 {
        return Err("Plate snapshot is empty or too large".to_owned());
    }
    if bytes[0..3] != [0xFF, 0xD8, 0xFF] {
        return Err("Plate snapshot must be a JPEG image".to_owned());
    }
    let snapshots = app.path().app_data_dir()
        .map_err(|error| format!("Cannot resolve app data directory: {error}"))?
        .join("plate_snapshots");
    fs::create_dir_all(&snapshots).map_err(|error| format!("Cannot create snapshot directory: {error}"))?;
    let safe_plate: String = normalize_plate(&plate).chars()
        .map(|character| if character.is_ascii_alphanumeric() { character } else { '_' })
        .collect();
    let stamp = Local::now().format("%Y%m%d-%H%M%S-%3f");
    let path = snapshots.join(format!("{stamp}_{safe_plate}.jpg"));
    fs::write(&path, bytes).map_err(|error| format!("Cannot save plate snapshot: {error}"))?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn get_plate_snapshot(path: String, app: AppHandle) -> Result<String, String> {
    let root = app.path().app_data_dir()
        .map_err(|error| format!("Cannot resolve app data directory: {error}"))?
        .join("plate_snapshots");
    let canonical_root = root.canonicalize()
        .map_err(|error| format!("Plate snapshot storage is unavailable: {error}"))?;
    let requested = PathBuf::from(path).canonicalize()
        .map_err(|error| format!("Cannot open plate snapshot: {error}"))?;
    if !requested.starts_with(&canonical_root) {
        return Err("Requested snapshot is outside the TunisANPR snapshot directory".to_owned());
    }
    let bytes = fs::read(requested).map_err(|error| format!("Cannot read plate snapshot: {error}"))?;
    if bytes.len() > 6 * 1024 * 1024 {
        return Err("Plate snapshot exceeds the preview size limit".to_owned());
    }
    Ok(BASE64.encode(bytes))
}

fn project_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}

fn read_env_value(content: &str, key: &str) -> Option<String> {
    content.lines().find_map(|line| {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') { return None; }
        let (name, value) = line.split_once('=')?;
        (name.trim() == key).then(|| value.trim().trim_matches('"').to_owned())
    })
}

fn settings_file() -> PathBuf { project_root().join("cv_engine").join(".env") }

fn read_cv_settings(state: &AppState) -> Result<CvSettings, String> {
    let path = settings_file();
    let content = fs::read_to_string(&path).unwrap_or_default();
    let database_path = state.db.path().to_string_lossy().into_owned();
    Ok(CvSettings {
        simulation_mode: read_env_value(&content, "SIMULATION_MODE").map(|v| v.eq_ignore_ascii_case("true")).unwrap_or(true),
        auto_simulation_fallback: read_env_value(&content, "AUTO_SIMULATION_FALLBACK").map(|v| v.eq_ignore_ascii_case("true")).unwrap_or(true),
        camera_source: read_env_value(&content, "CAMERA_SOURCE").unwrap_or_else(|| "0".to_owned()),
        confidence_threshold: read_env_value(&content, "CONFIDENCE_THRESHOLD").and_then(|v| v.parse().ok()).unwrap_or(0.35),
        python_executable: read_env_value(&content, "PYTHON_EXECUTABLE").unwrap_or_else(|| "python".to_owned()),
        config_path: path.to_string_lossy().into_owned(),
        database_path,
    })
}

#[tauri::command]
pub fn get_cv_settings(state: State<'_, AppState>) -> Result<CvSettings, String> {
    read_cv_settings(&state)
}

#[tauri::command]
pub fn update_cv_settings(payload: CvSettingsInput, state: State<'_, AppState>) -> Result<CvSettings, String> {
    if !(0.05..=0.95).contains(&payload.confidence_threshold) {
        return Err("Confidence threshold must be between 0.05 and 0.95".to_owned());
    }
    if payload.camera_source.trim().is_empty() {
        return Err("Camera source cannot be empty".to_owned());
    }
    if payload.python_executable.trim().is_empty() {
        return Err("Python executable cannot be empty".to_owned());
    }
    if payload.camera_source.chars().any(|c| c == '\r' || c == '\n')
        || payload.python_executable.chars().any(|c| c == '\r' || c == '\n') {
        return Err("Camera source and Python executable must each be a single line".to_owned());
    }
    let path = settings_file();
    let parent = path.parent().ok_or_else(|| "Invalid CV settings path".to_owned())?;
    fs::create_dir_all(parent).map_err(|error| format!("Cannot create CV settings directory: {error}"))?;
    let existing = fs::read_to_string(&path).unwrap_or_default();
    let updates = [
        ("SIMULATION_MODE", payload.simulation_mode.to_string()),
        ("AUTO_SIMULATION_FALLBACK", payload.auto_simulation_fallback.to_string()),
        ("CAMERA_SOURCE", payload.camera_source.trim().to_owned()),
        ("CONFIDENCE_THRESHOLD", format!("{:.2}", payload.confidence_threshold)),
        ("PYTHON_EXECUTABLE", payload.python_executable.trim().to_owned()),
    ];
    let mut found = vec![false; updates.len()];
    let mut lines = Vec::new();
    for line in existing.lines() {
        let mut replaced = false;
        if let Some((name, _)) = line.split_once('=') {
            for (index, (key, value)) in updates.iter().enumerate() {
                if name.trim() == *key {
                    lines.push(format!("{key}={value}"));
                    found[index] = true;
                    replaced = true;
                    break;
                }
            }
        }
        if !replaced { lines.push(line.to_owned()); }
    }
    for (index, (key, value)) in updates.iter().enumerate() {
        if !found[index] { lines.push(format!("{key}={value}")); }
    }
    let mut content = lines.join("\n");
    content.push('\n');
    fs::write(&path, content).map_err(|error| format!("Cannot save CV settings: {error}"))?;
    read_cv_settings(&state)
}

#[tauri::command]
pub fn start_cv_worker(state: State<'_, AppState>) -> Result<String, String> {
    let mut process = state.cv_process.lock().map_err(|_| "CV process lock was poisoned".to_owned())?;
    let running = match process.as_mut() {
        Some(child) => match child.try_wait() {
            Ok(None) => true,
            Ok(Some(_)) => false,
            Err(error) => return Err(format!("Cannot inspect CV worker process: {error}")),
        },
        None => false,
    };
    if running { return Ok("CV worker is already running".to_owned()); }
    if process.is_some() { *process = None; }
    let root = project_root();
    let script = root.join("cv_engine").join("main.py");
    if !script.exists() {
        return Err(format!("CV worker script not found: {}. Packaged sidecar support is required for installed builds.", script.display()));
    }
    let env_content = fs::read_to_string(settings_file()).unwrap_or_default();
    let python = read_env_value(&env_content, "PYTHON_EXECUTABLE").unwrap_or_else(|| "python".to_owned());
    let log_dir = root.join("cv_engine").join("logs");
    fs::create_dir_all(&log_dir).map_err(|error| format!("Cannot create CV log directory: {error}"))?;
    let log = OpenOptions::new().create(true).append(true).open(log_dir.join("worker.log"))
        .map_err(|error| format!("Cannot open CV worker log: {error}"))?;
    let error_log = log.try_clone().map_err(|error| format!("Cannot duplicate CV worker log: {error}"))?;
    let mut command = Command::new(&python);
    command.arg("-u").arg(script).current_dir(&root)
        .env("PYTHONUNBUFFERED", "1")
        .stdout(Stdio::from(log)).stderr(Stdio::from(error_log));
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; command.creation_flags(0x08000000); }
    let child = command.spawn().map_err(|error| format!("Cannot start Python CV worker using '{python}': {error}. Install Python dependencies or run npm run cv manually."))?;
    let pid = child.id();
    *process = Some(child);
    Ok(format!("CV worker started (PID {pid}). Logs: {}", log_dir.join("worker.log").display()))
}

#[tauri::command]
pub fn stop_cv_worker(state: State<'_, AppState>) -> Result<String, String> {
    let mut process = state.cv_process.lock().map_err(|_| "CV process lock was poisoned".to_owned())?;
    let Some(mut child) = process.take() else { return Ok("No managed CV worker is running".to_owned()); };
    child.kill().map_err(|error| format!("Cannot stop CV worker: {error}"))?;
    let _ = child.wait();
    Ok("CV worker stopped".to_owned())
}

impl Drop for AppState {
    fn drop(&mut self) {
        if let Ok(process) = self.cv_process.get_mut() {
            if let Some(mut child) = process.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

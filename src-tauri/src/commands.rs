use crate::db::{normalize_plate, Database};
use crate::models::{
    ApproveEntryInput, BarrierResult, ExportResult, LogFilters, SystemStatus, VehicleRecord,
    VehicleUpsertInput,
};
use chrono::Local;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub db: Database,
    /// Becomes true only after the Python worker reports an active camera stream.
    pub camera_connected: AtomicBool,
    /// Enabled by default so first launch is usable without a physical camera.
    pub simulation_mode: AtomicBool,
}

impl AppState {
    pub fn new(db: Database) -> Self {
        Self {
            db,
            camera_connected: AtomicBool::new(false),
            simulation_mode: AtomicBool::new(true),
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

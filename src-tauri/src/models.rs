use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleRecord {
    pub plate: String,
    pub driver_name: String,
    pub company: String,
    pub phone: String,
    pub default_purpose: String,
    pub status: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleUpsertInput {
    pub plate: String,
    pub driver_name: String,
    pub company: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub default_purpose: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApproveEntryInput {
    pub plate: String,
    pub driver_name: String,
    pub company: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub purpose: String,
    pub direction: String,
    /// Confidence is expressed as a percentage (0.0 to 100.0), matching the UI.
    pub confidence: Option<f64>,
    pub gate_name: Option<String>,
    pub plate_image_path: Option<String>,
    /// Existing records keep their current status unless an explicit status is supplied.
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccessLog {
    pub id: i64,
    pub plate: String,
    pub driver_name: String,
    pub company: String,
    pub phone: String,
    pub purpose: String,
    pub direction: String,
    pub confidence: Option<f64>,
    pub gate_name: String,
    pub plate_image_path: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LogFilters {
    pub search: Option<String>,
    pub direction: Option<String>,
    pub from_date: Option<String>,
    pub to_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatus {
    pub database_connected: bool,
    pub camera_connected: bool,
    pub simulation_mode: bool,
    pub database_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarrierResult {
    pub accepted: bool,
    pub physical: bool,
    pub mode: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub path: String,
    pub rows_exported: usize,
}


#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSettings {
    pub simulation_mode: bool,
    pub auto_simulation_fallback: bool,
    pub camera_source: String,
    pub confidence_threshold: f64,
    pub python_executable: String,
    pub config_path: String,
    pub database_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSettingsInput {
    pub simulation_mode: bool,
    pub auto_simulation_fallback: bool,
    pub camera_source: String,
    pub confidence_threshold: f64,
    pub python_executable: String,
}

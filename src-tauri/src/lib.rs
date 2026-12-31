mod commands;
mod db;
mod models;

use commands::AppState;
use db::Database;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_data_dir)?;

            let database_path = app_data_dir.join("tunisanpr.sqlite3");
            let database = Database::open(database_path)
                .map_err(std::io::Error::other)?;

            app.manage(AppState::new(database));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::lookup_plate,
            commands::approve_entry,
            commands::get_logs,
            commands::export_logs_csv,
            commands::get_system_status,
            commands::report_cv_status,
            commands::trigger_gate_barrier,
            commands::get_registry,
            commands::upsert_vehicle,
            commands::delete_vehicle,
            commands::save_plate_snapshot,
            commands::get_plate_snapshot,
            commands::get_cv_settings,
            commands::update_cv_settings,
            commands::start_cv_worker,
            commands::stop_cv_worker
        ])
        .run(tauri::generate_context!())
        .expect("error while running TunisANPR desktop application");
}

use crate::models::{
    AccessLog, ApproveEntryInput, LogFilters, VehicleRecord, VehicleUpsertInput,
};
use rusqlite::{params, params_from_iter, types::Value, Connection, OptionalExtension};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

const INITIAL_MIGRATION: &str = include_str!("../migrations/0001_initial.sql");

pub struct Database {
    connection: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    pub fn open(path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Cannot create database directory: {error}"))?;
        }

        let mut connection = Connection::open(&path)
            .map_err(|error| format!("Cannot open SQLite database: {error}"))?;
        connection
            .busy_timeout(Duration::from_secs(5))
            .map_err(|error| format!("Cannot configure SQLite busy timeout: {error}"))?;
        connection
            .execute_batch(
                "PRAGMA foreign_keys = ON;
                 PRAGMA journal_mode = WAL;
                 PRAGMA synchronous = NORMAL;",
            )
            .map_err(|error| format!("Cannot configure SQLite: {error}"))?;

        let schema_version: i32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(|error| format!("Cannot read database schema version: {error}"))?;

        if schema_version < 1 {
            let transaction = connection
                .transaction()
                .map_err(|error| format!("Cannot start schema migration: {error}"))?;
            transaction
                .execute_batch(INITIAL_MIGRATION)
                .map_err(|error| format!("Initial database migration failed: {error}"))?;
            transaction
                .pragma_update(None, "user_version", 1)
                .map_err(|error| format!("Cannot update schema version: {error}"))?;
            transaction
                .commit()
                .map_err(|error| format!("Cannot commit schema migration: {error}"))?;
        }

        Ok(Self {
            connection: Mutex::new(connection),
            path,
        })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    fn lock(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.connection
            .lock()
            .map_err(|_| "Database connection mutex was poisoned".to_owned())
    }

    pub fn healthcheck(&self) -> Result<(), String> {
        let connection = self.lock()?;
        let value: i64 = connection
            .query_row("SELECT 1", [], |row| row.get(0))
            .map_err(|error| format!("SQLite health check failed: {error}"))?;
        if value == 1 {
            Ok(())
        } else {
            Err("SQLite health check returned an unexpected value".to_owned())
        }
    }

    pub fn lookup_plate(&self, plate: &str) -> Result<Option<VehicleRecord>, String> {
        let plate = normalize_plate(plate);
        let connection = self.lock()?;
        connection
            .query_row(
                "SELECT plate, driver_name, company, phone, default_purpose, status, updated_at
                 FROM vehicles_registry WHERE plate = ?1",
                [plate],
                map_vehicle,
            )
            .optional()
            .map_err(|error| format!("Plate lookup failed: {error}"))
    }

    pub fn upsert_vehicle(&self, input: &VehicleUpsertInput) -> Result<VehicleRecord, String> {
        let plate = normalize_plate(&input.plate);
        validate_plate(&plate)?;
        let status = normalize_status(&input.status)?;
        if input.driver_name.trim().is_empty() {
            return Err("Driver name is required".to_owned());
        }
        if input.company.trim().is_empty() {
            return Err("Company is required".to_owned());
        }

        let mut connection = self.lock()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Cannot start registry update: {error}"))?;
        transaction
            .execute(
                "INSERT INTO vehicles_registry
                    (plate, driver_name, company, phone, default_purpose, status, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, CURRENT_TIMESTAMP)
                 ON CONFLICT(plate) DO UPDATE SET
                    driver_name = excluded.driver_name,
                    company = excluded.company,
                    phone = excluded.phone,
                    default_purpose = excluded.default_purpose,
                    status = excluded.status,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    plate,
                    input.driver_name.trim(),
                    input.company.trim(),
                    input.phone.trim(),
                    input.default_purpose.trim(),
                    status
                ],
            )
            .map_err(|error| format!("Registry upsert failed: {error}"))?;

        let vehicle = transaction
            .query_row(
                "SELECT plate, driver_name, company, phone, default_purpose, status, updated_at
                 FROM vehicles_registry WHERE plate = ?1",
                [plate],
                map_vehicle,
            )
            .map_err(|error| format!("Cannot read saved registry record: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Cannot commit registry update: {error}"))?;
        Ok(vehicle)
    }

    pub fn delete_vehicle(&self, plate: &str) -> Result<bool, String> {
        let plate = normalize_plate(plate);
        let connection = self.lock()?;
        let affected = connection
            .execute("DELETE FROM vehicles_registry WHERE plate = ?1", [plate])
            .map_err(|error| format!("Registry delete failed: {error}"))?;
        Ok(affected > 0)
    }

    pub fn get_registry(
        &self,
        search: Option<&str>,
        status: Option<&str>,
    ) -> Result<Vec<VehicleRecord>, String> {
        let connection = self.lock()?;
        let mut sql = String::from(
            "SELECT plate, driver_name, company, phone, default_purpose, status, updated_at
             FROM vehicles_registry WHERE 1 = 1",
        );
        let mut values: Vec<Value> = Vec::new();

        if let Some(search) = search.map(str::trim).filter(|value| !value.is_empty()) {
            sql.push_str(
                " AND (plate LIKE ? OR driver_name LIKE ? OR company LIKE ? OR phone LIKE ?)",
            );
            let pattern = Value::Text(format!("%{search}%"));
            values.extend([pattern.clone(), pattern.clone(), pattern.clone(), pattern]);
        }
        if let Some(status) = status.map(str::trim).filter(|value| !value.is_empty()) {
            let normalized = normalize_status(status)?;
            sql.push_str(" AND status = ?");
            values.push(Value::Text(normalized));
        }
        sql.push_str(" ORDER BY updated_at DESC, plate ASC");

        let mut statement = connection
            .prepare(&sql)
            .map_err(|error| format!("Cannot prepare registry query: {error}"))?;
        let rows = statement
            .query_map(params_from_iter(values.iter()), map_vehicle)
            .map_err(|error| format!("Registry query failed: {error}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Cannot read registry records: {error}"))
    }

    pub fn approve_entry(&self, input: &ApproveEntryInput) -> Result<AccessLog, String> {
        let plate = normalize_plate(&input.plate);
        validate_plate(&plate)?;
        let direction = normalize_direction(&input.direction)?;
        let requested_status = input
            .status
            .as_deref()
            .map(normalize_status)
            .transpose()?;
        if input.driver_name.trim().is_empty() {
            return Err("Driver name is required before approval".to_owned());
        }
        if input.company.trim().is_empty() {
            return Err("Company is required before approval".to_owned());
        }
        if let Some(confidence) = input.confidence {
            if !(0.0..=100.0).contains(&confidence) {
                return Err("Confidence must be between 0 and 100".to_owned());
            }
        }

        let gate_name = input
            .gate_name
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("Gate 01 — Main Entrance");
        let mut connection = self.lock()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Cannot start entry transaction: {error}"))?;

        let existing_status: Option<String> = transaction
            .query_row(
                "SELECT status FROM vehicles_registry WHERE plate = ?1",
                [&plate],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Cannot verify vehicle status: {error}"))?;

        if existing_status.as_deref() == Some("BLOCKED")
            || requested_status.as_deref() == Some("BLOCKED")
        {
            return Err("This vehicle is BLOCKED. Entry cannot be approved.".to_owned());
        }

        let status = requested_status
            .or(existing_status)
            .unwrap_or_else(|| "VISITOR".to_owned());

        transaction
            .execute(
                "INSERT INTO vehicles_registry
                    (plate, driver_name, company, phone, default_purpose, status, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, CURRENT_TIMESTAMP)
                 ON CONFLICT(plate) DO UPDATE SET
                    driver_name = excluded.driver_name,
                    company = excluded.company,
                    phone = excluded.phone,
                    default_purpose = excluded.default_purpose,
                    status = excluded.status,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    plate,
                    input.driver_name.trim(),
                    input.company.trim(),
                    input.phone.trim(),
                    input.purpose.trim(),
                    status
                ],
            )
            .map_err(|error| format!("Cannot update vehicle registry: {error}"))?;

        transaction
            .execute(
                "INSERT INTO access_logs
                    (plate, driver_name, company, phone, purpose, direction, confidence, gate_name, plate_image_path)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    plate,
                    input.driver_name.trim(),
                    input.company.trim(),
                    input.phone.trim(),
                    input.purpose.trim(),
                    direction,
                    input.confidence,
                    gate_name,
                    input.plate_image_path
                ],
            )
            .map_err(|error| format!("Cannot insert access log: {error}"))?;

        let id = transaction.last_insert_rowid();
        let log = transaction
            .query_row(
                "SELECT id, plate, driver_name, company, phone, purpose, direction, confidence,
                        gate_name, plate_image_path, created_at
                 FROM access_logs WHERE id = ?1",
                [id],
                map_access_log,
            )
            .map_err(|error| format!("Cannot read inserted access log: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Cannot commit approved entry: {error}"))?;
        Ok(log)
    }

    pub fn get_logs(
        &self,
        filters: &LogFilters,
        limit: usize,
        offset: usize,
    ) -> Result<Vec<AccessLog>, String> {
        let connection = self.lock()?;
        let (sql, mut values) = build_logs_query(filters);
        let sql = format!(
            "{sql} ORDER BY datetime(created_at) DESC, id DESC LIMIT ? OFFSET ?"
        );
        values.push(Value::Integer(limit.min(100_000) as i64));
        values.push(Value::Integer(offset.min(10_000_000) as i64));
        let mut statement = connection
            .prepare(&sql)
            .map_err(|error| format!("Cannot prepare access log query: {error}"))?;
        let rows = statement
            .query_map(params_from_iter(values.iter()), map_access_log)
            .map_err(|error| format!("Access log query failed: {error}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Cannot read access logs: {error}"))
    }
}

fn build_logs_query(filters: &LogFilters) -> (String, Vec<Value>) {
    let mut sql = String::from(
        "SELECT id, plate, driver_name, company, phone, purpose, direction, confidence,
                gate_name, plate_image_path, created_at
         FROM access_logs WHERE 1 = 1",
    );
    let mut values = Vec::new();

    if let Some(search) = filters.search.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        sql.push_str(
            " AND (plate LIKE ? OR driver_name LIKE ? OR company LIKE ? OR phone LIKE ? OR purpose LIKE ?)",
        );
        let pattern = Value::Text(format!("%{search}%"));
        values.extend([
            pattern.clone(),
            pattern.clone(),
            pattern.clone(),
            pattern.clone(),
            pattern,
        ]);
    }
    if let Some(direction) = filters.direction.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        sql.push_str(" AND direction = ?");
        values.push(Value::Text(direction.to_ascii_uppercase()));
    }
    if let Some(from_date) = filters.from_date.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        sql.push_str(" AND date(created_at) >= date(?)");
        values.push(Value::Text(from_date.to_owned()));
    }
    if let Some(to_date) = filters.to_date.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        sql.push_str(" AND date(created_at) <= date(?)");
        values.push(Value::Text(to_date.to_owned()));
    }
    (sql, values)
}

fn map_vehicle(row: &rusqlite::Row<'_>) -> rusqlite::Result<VehicleRecord> {
    Ok(VehicleRecord {
        plate: row.get(0)?,
        driver_name: row.get(1)?,
        company: row.get(2)?,
        phone: row.get(3)?,
        default_purpose: row.get(4)?,
        status: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn map_access_log(row: &rusqlite::Row<'_>) -> rusqlite::Result<AccessLog> {
    Ok(AccessLog {
        id: row.get(0)?,
        plate: row.get(1)?,
        driver_name: row.get(2)?,
        company: row.get(3)?,
        phone: row.get(4)?,
        purpose: row.get(5)?,
        direction: row.get(6)?,
        confidence: row.get(7)?,
        gate_name: row.get(8)?,
        plate_image_path: row.get(9)?,
        created_at: row.get(10)?,
    })
}

pub fn normalize_plate(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase()
}

fn validate_plate(plate: &str) -> Result<(), String> {
    if plate.is_empty() || plate.len() > 32 {
        return Err("License plate must contain between 1 and 32 characters".to_owned());
    }
    if !plate
        .chars()
        .all(|character| character.is_alphanumeric() || character.is_whitespace() || character == '-')
    {
        return Err("License plate contains unsupported characters".to_owned());
    }
    Ok(())
}

fn normalize_status(status: &str) -> Result<String, String> {
    let status = status.trim().to_ascii_uppercase();
    match status.as_str() {
        "AUTHORIZED" | "VISITOR" | "BLOCKED" => Ok(status),
        _ => Err("Status must be AUTHORIZED, VISITOR, or BLOCKED".to_owned()),
    }
}

fn normalize_direction(direction: &str) -> Result<String, String> {
    let direction = direction.trim().to_ascii_uppercase();
    match direction.as_str() {
        "IN" | "OUT" => Ok(direction),
        _ => Err("Direction must be IN or OUT".to_owned()),
    }
}

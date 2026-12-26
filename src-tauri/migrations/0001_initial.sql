-- Schema version 1. Applied atomically at first launch by db.rs.
CREATE TABLE IF NOT EXISTS vehicles_registry (
    plate           TEXT PRIMARY KEY NOT NULL,
    driver_name     TEXT NOT NULL DEFAULT '',
    company         TEXT NOT NULL DEFAULT '',
    phone           TEXT NOT NULL DEFAULT '',
    default_purpose TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'VISITOR'
                    CHECK (status IN ('AUTHORIZED', 'VISITOR', 'BLOCKED')),
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS access_logs (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    plate            TEXT NOT NULL,
    driver_name      TEXT NOT NULL,
    company          TEXT NOT NULL,
    phone            TEXT NOT NULL DEFAULT '',
    purpose          TEXT NOT NULL DEFAULT '',
    direction        TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    confidence       REAL,
    gate_name        TEXT NOT NULL DEFAULT 'Gate 01 — Main Entrance',
    plate_image_path TEXT,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_access_logs_created_at ON access_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_logs_plate_created_at ON access_logs(plate, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicles_registry_status ON vehicles_registry(status);

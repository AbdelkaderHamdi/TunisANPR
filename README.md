# TunisANPR

TunisANPR is a Tauri v2 desktop application foundation for Tunisian automatic number plate recognition and vehicle gate check-in.

## Current implementation stage

This first foundation includes:

- Tauri v2 + React + TypeScript + Vite project scaffolding.
- Rust-managed local SQLite database with startup migration versioning.
- `vehicles_registry` and `access_logs` tables, indexed for plate lookups and chronological logs.
- Transactional entry approval: registry upsert and access-log insert commit together.
- Tauri commands for plate lookup, approval, logs, CSV export, system health, barrier simulation, and registry CRUD.
- An initial React shell with the prototype's design tokens, typography, and compact header navigation.

The pixel-matched Live Gate screen, full Logs / Registry / Settings pages, and Python YOLO/SORT/EasyOCR worker are subsequent implementation stages. The camera status is deliberately reported as offline until a CV worker actually connects. Simulation mode is enabled by default in the Rust state and will be served by the Python worker in the CV stage.

## Project tree

```text
TunisANPR/
├── cv_engine/                  # Python CV worker (next stage)
├── assets/                     # App assets and camera/test samples
├── src/
│   ├── components/             # React components (next stage)
│   ├── lib/
│   │   ├── backend.ts          # Typed Tauri IPC client
│   │   └── types.ts            # Frontend data contracts
│   ├── App.tsx
│   ├── main.tsx
│   └── styles.css              # Prototype design tokens / shell
├── src-tauri/
│   ├── capabilities/default.json
│   ├── migrations/0001_initial.sql
│   ├── src/
│   │   ├── commands.rs         # Tauri IPC commands
│   │   ├── db.rs               # SQLite access and transactions
│   │   ├── lib.rs
│   │   ├── main.rs
│   │   └── models.rs
│   ├── Cargo.toml
│   ├── build.rs
│   └── tauri.conf.json
├── index.html
├── package.json
├── tsconfig*.json
└── vite.config.ts
```

## Requirements

- Node.js 22.12+ and npm.
- Rust stable toolchain (`rustup`, `cargo`, `rustc`).
- Tauri platform prerequisites.

### Windows prerequisites

1. Install the Rust stable toolchain from <https://www.rust-lang.org/tools/install>.
2. Install Microsoft C++ Build Tools with the **Desktop development with C++** workload (MSVC linker and Windows SDK).
3. Install the Microsoft Edge WebView2 Runtime if it is not already present.

Official platform setup: <https://v2.tauri.app/start/prerequisites/>

## Run in development

From the repository root:

```powershell
npm install
npm run tauri dev
```

To build a desktop installer/bundle:

```powershell
npm run tauri build
```

For frontend-only styling work in a browser (without the Rust IPC backend):

```powershell
npm run dev
```

## SQLite location

The database is created automatically under Tauri's application data directory:

```text
tunisanpr.sqlite3
```

The exact path is returned by `get_system_status`. CSV exports are written to an `exports/` subdirectory of the same application data directory. No external database server is required.

## Rust IPC commands

| Command | Purpose |
|---|---|
| `lookup_plate` | Finds a registry record by normalized plate. |
| `approve_entry` | Atomically upserts the registry record and inserts an IN/OUT access log. BLOCKED vehicles are rejected. |
| `get_logs` | Retrieves paginated logs with search, direction, and date filters. |
| `export_logs_csv` | Writes matching logs to an Excel-friendly UTF-8 CSV and returns the file path. |
| `get_system_status` | Checks SQLite health and reports camera / simulation status. |
| `trigger_gate_barrier` | Validates the IN/OUT request and returns a clearly marked simulation acknowledgement; it does not actuate physical hardware. |
| `get_registry` | Searches registry rows by text and optional status. |
| `upsert_vehicle` | Creates or edits a registry record. |
| `delete_vehicle` | Deletes a registry record without deleting historical access logs. |

### Approval payload example

Frontend code should call `approve_entry` with a `payload` object using camelCase keys:

```ts
await invoke('approve_entry', {
  payload: {
    plate: '214 TN 8492',
    driverName: 'Mohamed Ben Ali',
    company: 'STEG',
    phone: '+216 98 412 300',
    purpose: 'Delivery - Gate 01',
    direction: 'IN',
    confidence: 98.2,
    gateName: 'Gate 01 — Main Entrance',
    plateImagePath: null,
    status: 'AUTHORIZED'
  }
});
```

After successful logging, the UI can call `trigger_gate_barrier` and display its `mode` and `physical` fields. The current barrier implementation is intentionally simulation-only.

## Database migration behavior

`db.rs` reads SQLite's `PRAGMA user_version`. Version 1 runs `migrations/0001_initial.sql` in a transaction and then records schema version 1. Future schema changes should be added as numbered migrations and applied sequentially; do not edit an already released migration.

## Notes

- The schema stores OCR confidence as a percentage from 0 to 100 to match the prototype's `98.2%` display.
- Plate normalization trims and collapses whitespace and uppercases Latin characters. Arabic characters are retained; OCR transliteration/mapping belongs in the Python normalization module.
- The Python worker is not yet bundled or launched by Tauri in this first backend milestone.

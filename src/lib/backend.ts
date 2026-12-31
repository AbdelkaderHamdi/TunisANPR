import { invoke } from '@tauri-apps/api/core';
import type {
  AccessLog,
  ApproveEntryInput,
  SystemStatus,
  VehicleRecord,
  CvSettings,
  CvSettingsInput,
} from './types';

export const backend = {
  lookupPlate: (plate: string) =>
    invoke<VehicleRecord | null>('lookup_plate', { plate }),

  approveEntry: (payload: ApproveEntryInput) =>
    invoke<AccessLog>('approve_entry', { payload }),

  getLogs: (filters: {
    search?: string;
    direction?: 'IN' | 'OUT';
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  } = {}) => invoke<AccessLog[]>('get_logs', filters),

  exportLogsCsv: (filters: {
    search?: string;
    direction?: 'IN' | 'OUT';
    fromDate?: string;
    toDate?: string;
  } = {}) =>
    invoke<{ path: string; rowsExported: number }>('export_logs_csv', filters),

  getSystemStatus: () => invoke<SystemStatus>('get_system_status'),

  reportCvStatus: (cameraConnected: boolean, simulationMode: boolean) =>
    invoke<void>('report_cv_status', { cameraConnected, simulationMode }),

  triggerGateBarrier: (direction: 'IN' | 'OUT') =>
    invoke<{
      accepted: boolean;
      physical: boolean;
      mode: string;
      message: string;
    }>('trigger_gate_barrier', { direction }),

  getRegistry: (filters: { search?: string; status?: string } = {}) =>
    invoke<VehicleRecord[]>('get_registry', filters),

  upsertVehicle: (payload: {
    plate: string;
    driverName: string;
    company: string;
    phone: string;
    defaultPurpose: string;
    status: VehicleRecord['status'];
  }) => invoke<VehicleRecord>('upsert_vehicle', { payload }),

  deleteVehicle: (plate: string) => invoke<boolean>('delete_vehicle', { plate }),

  savePlateSnapshot: (imageB64: string, plate: string) =>
    invoke<string>('save_plate_snapshot', { imageB64, plate }),

  getPlateSnapshot: (path: string) => invoke<string>('get_plate_snapshot', { path }),

  getCvSettings: () => invoke<CvSettings>('get_cv_settings'),

  updateCvSettings: (payload: CvSettingsInput) =>
    invoke<CvSettings>('update_cv_settings', { payload }),

  startCvWorker: () => invoke<string>('start_cv_worker'),

  stopCvWorker: () => invoke<string>('stop_cv_worker'),
};

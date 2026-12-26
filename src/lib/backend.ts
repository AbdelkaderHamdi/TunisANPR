import { invoke } from '@tauri-apps/api/core';
import type {
  AccessLog,
  ApproveEntryInput,
  SystemStatus,
  VehicleRecord,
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
};

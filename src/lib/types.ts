export type VehicleStatus = 'AUTHORIZED' | 'VISITOR' | 'BLOCKED';
export type GateDirection = 'IN' | 'OUT';

export interface VehicleRecord {
  plate: string;
  driverName: string;
  company: string;
  phone: string;
  defaultPurpose: string;
  status: VehicleStatus;
  updatedAt: string;
}

export interface ApproveEntryInput {
  plate: string;
  driverName: string;
  company: string;
  phone: string;
  purpose: string;
  direction: GateDirection;
  confidence: number | null;
  gateName?: string;
  plateImagePath?: string | null;
  status?: VehicleStatus;
}

export interface AccessLog {
  id: number;
  plate: string;
  driverName: string;
  company: string;
  phone: string;
  purpose: string;
  direction: GateDirection;
  confidence: number | null;
  gateName: string;
  plateImagePath: string | null;
  createdAt: string;
}

export interface SystemStatus {
  databaseConnected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
  databasePath: string;
}

export interface CvSettings {
  simulationMode: boolean;
  autoSimulationFallback: boolean;
  cameraSource: string;
  confidenceThreshold: number;
  pythonExecutable: string;
  configPath: string;
  databasePath: string;
}

export interface CvSettingsInput {
  simulationMode: boolean;
  autoSimulationFallback: boolean;
  cameraSource: string;
  confidenceThreshold: number;
  pythonExecutable: string;
}

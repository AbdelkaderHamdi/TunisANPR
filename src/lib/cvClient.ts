export interface CvDetection {
  type: 'detection';
  plate: string;
  confidence: number;
  ocr_confidence?: number;
  track_id: number;
  bbox: number[];
  vehicle_bbox?: number[] | null;
  cropped_plate_b64: string;
  timestamp: string;
  source: 'camera' | 'simulation';
}

export interface CvStatus {
  type: 'status';
  connected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
  mode: 'camera' | 'simulation';
  message: string;
  timestamp: string;
}

export type CvMessage =
  | CvDetection
  | CvStatus
  | { type: 'frame'; image_b64: string; timestamp: string }
  | { type: 'hello'; service: string; protocol: number }
  | { type: 'pong' };

export interface CvStreamHandlers {
  onConnection: (connected: boolean) => void;
  onMessage: (message: CvMessage) => void;
}

const CV_SOCKET_URL = 'ws://127.0.0.1:8765';

/** Connect to the local Python worker and retry while the desktop app is open. */
export function subscribeCvStream(handlers: CvStreamHandlers): () => void {
  let socket: WebSocket | null = null;
  let reconnectTimer: number | undefined;
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    socket = new WebSocket(CV_SOCKET_URL);

    socket.onopen = () => handlers.onConnection(true);
    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const message = JSON.parse(event.data) as CvMessage;
        handlers.onMessage(message);
      } catch {
        // Ignore malformed or unsupported worker messages without breaking the UI.
      }
    };
    socket.onerror = () => socket?.close();
    socket.onclose = () => {
      handlers.onConnection(false);
      if (!stopped) reconnectTimer = window.setTimeout(connect, 2000);
    };
  };

  connect();
  return () => {
    stopped = true;
    if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
    socket?.close();
  };
}

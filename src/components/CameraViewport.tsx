import { useEffect, useState } from 'react';
import type { CvDetection } from '../lib/cvClient';

interface CameraViewportProps {
  frame: string | null;
  detection: CvDetection | null;
  cvConnected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
  modeMessage: string;
}

export default function CameraViewport({ frame, detection, cvConnected, cameraConnected, simulationMode, modeMessage }: CameraViewportProps) {
  const [clock, setClock] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="card camera-card" aria-label="Live camera viewport">
      <div className="card-head">
        <div className="cam-title"><span className={`live ${cameraConnected ? '' : 'sim-live'}`}>● {cameraConnected ? 'LIVE' : simulationMode ? 'MOCK' : 'OFFLINE'}</span>Gate 01 — Main Entrance</div>
        <div className="cam-meta">CAM-01 · {cameraConnected ? 'USB / RTSP' : 'SIMULATION'} · {cvConnected ? 'STREAM OK' : 'NO STREAM'}</div>
      </div>
      <div className={`camera ${frame ? 'camera-has-frame' : ''}`}>
        {frame ? <img className="camera-stream" src={`data:image/jpeg;base64,${frame}`} alt="Annotated gate camera feed" /> : (
          <div className="camera-fallback">
            <div className="gate-post left" /><div className="gate-post right" />
            <div className="lane-line" /><div className="fallback-car"><div className="fallback-glass" /><div className="fallback-plate">214 TN 8492</div></div>
            <div className="fallback-note"><strong>{cvConnected ? 'Waiting for first frame' : 'CV engine disconnected'}</strong><span>Start the worker from Camera & Settings or run <code>npm run cv</code>.</span></div>
          </div>
        )}
        <div className="camera-label">● CAMERA FEED / GATE 01</div>
        <div className="camera-time">{clock.toLocaleTimeString()}</div>
        {detection && <div className="roi"><small>PLATE DETECTED · TRACK #{detection.track_id}</small><strong>{detection.plate || 'READING…'}</strong></div>}
      </div>
      <div className="camera-footer">
        <span><i className={`dot ${cvConnected ? 'online' : 'offline'}`} /> {cvConnected ? 'WebSocket connected' : 'WebSocket disconnected'}</span>
        <span>{modeMessage || 'Waiting for CV engine status'}</span>
      </div>
    </section>
  );
}

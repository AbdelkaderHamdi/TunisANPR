import type { CvDetection } from '../lib/cvClient';

interface CvEnginePanelProps {
  connected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
  modeMessage: string;
  frame: string | null;
  detection: CvDetection | null;
}

export default function CvEnginePanel({
  connected,
  cameraConnected,
  simulationMode,
  modeMessage,
  frame,
  detection,
}: CvEnginePanelProps) {
  return (
    <section className="cv-workspace" aria-label="Computer vision engine status">
      <div className="cv-feed-card">
        <div className="cv-feed-header">
          <div>
            <span className="cv-live-dot" />
            <strong>GATE 01 — CAMERA FEED</strong>
          </div>
          <span className={`cv-mode ${simulationMode ? 'simulation' : 'live'}`}>
            {simulationMode ? 'SIMULATION' : 'LIVE CAMERA'}
          </span>
        </div>
        <div className="cv-frame">
          {frame ? (
            <img src={`data:image/jpeg;base64,${frame}`} alt="Annotated TunisANPR camera feed" />
          ) : (
            <div className="cv-empty-state">
              <span className="cv-empty-icon">▣</span>
              <strong>{connected ? 'Waiting for camera frames' : 'CV worker not connected'}</strong>
              <span>Start the Python worker to display the live or simulated feed.</span>
            </div>
          )}
          {detection && (
            <div className="cv-feed-plate">
              <span>PLATE DETECTED · TRACK #{detection.track_id}</span>
              <strong>{detection.plate || 'Reading plate…'}</strong>
            </div>
          )}
        </div>
        <div className="cv-feed-footer">
          <span><i className={`dot ${connected ? 'online' : 'offline'}`} /> WebSocket {connected ? 'connected' : 'disconnected'}</span>
          <span>{modeMessage || 'Waiting for worker status'}</span>
        </div>
      </div>

      <aside className="cv-detection-card">
        <div className="cv-detection-title">
          <span>RECOGNITION RESULT</span>
          <span className={cameraConnected || simulationMode ? 'good' : 'muted'}>
            {cameraConnected ? 'CAMERA' : simulationMode ? 'MOCK' : 'OFFLINE'}
          </span>
        </div>
        {detection ? (
          <>
            {detection.cropped_plate_b64 ? (
              <img
                className="cv-plate-crop"
                src={`data:image/jpeg;base64,${detection.cropped_plate_b64}`}
                alt={`Cropped plate ${detection.plate}`}
              />
            ) : (
              <div className="cv-plate-crop cv-no-crop">Plate crop unavailable</div>
            )}
            <div className="cv-recognized-label">RECOGNIZED PLATE</div>
            <div className="cv-recognized-plate">{detection.plate || '—'}</div>
            <div className="cv-metrics">
              <div><span>Detector confidence</span><strong>{detection.confidence.toFixed(1)}%</strong></div>
              <div><span>OCR confidence</span><strong>{(detection.ocr_confidence ?? 0).toFixed(1)}%</strong></div>
              <div><span>Tracking ID</span><strong>#{detection.track_id}</strong></div>
            </div>
            <div className="cv-source-note">Source: {detection.source} · {new Date(detection.timestamp).toLocaleTimeString()}</div>
          </>
        ) : (
          <div className="cv-no-detection">
            <strong>No plate detected yet</strong>
            <span>A detection and cropped plate preview will appear here.</span>
          </div>
        )}
      </aside>
    </section>
  );
}

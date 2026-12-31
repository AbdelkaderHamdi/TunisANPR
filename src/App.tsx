import { useEffect, useState } from 'react';
import { backend } from './lib/backend';
import type { SystemStatus } from './lib/types';
import { subscribeCvStream } from './lib/cvClient';
import type { CvDetection, CvMessage } from './lib/cvClient';
import CvEnginePanel from './components/CvEnginePanel';

const sections = ['Live Gate', 'Entry Logs', 'Registry / Whitelist', 'Camera & Settings'] as const;
type Section = (typeof sections)[number];

export default function App() {
  const [section, setSection] = useState<Section>('Live Gate');
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const [backendError, setBackendError] = useState('');
  const [cvConnected, setCvConnected] = useState(false);
  const [cvCameraConnected, setCvCameraConnected] = useState(false);
  const [simulationMode, setSimulationMode] = useState(true);
  const [modeMessage, setModeMessage] = useState('Starting CV worker connection…');
  const [frame, setFrame] = useState<string | null>(null);
  const [latestDetection, setLatestDetection] = useState<CvDetection | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await backend.getSystemStatus();
        if (active) {
          setSystem(result);
          setBackendError('');
        }
      } catch (error) {
        if (active) {
          setSystem(null);
          setBackendError(String(error));
        }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => subscribeCvStream({
    onConnection: (connected) => {
      setCvConnected(connected);
      if (!connected) setModeMessage('CV worker unavailable — start cv_engine/main.py');
    },
    onMessage: (message: CvMessage) => {
      if (message.type === 'status') {
        setCvCameraConnected(message.cameraConnected);
        setSimulationMode(message.simulationMode);
        setModeMessage(message.message);
      } else if (message.type === 'frame') {
        setFrame(message.image_b64);
      } else if (message.type === 'detection') {
        setLatestDetection(message);
      }
    },
  }), []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">▱</span>
          <span>TunisANPR</span>
        </div>
        <nav className="topnav" aria-label="Application sections">
          {sections.map((item) => (
            <button
              className={`nav-tab ${section === item ? 'active' : ''}`}
              key={item}
              onClick={() => setSection(item)}
              type="button"
            >
              {item}
            </button>
          ))}
        </nav>
        <div className="connection-status">
          <span className="connection-item">
            <i className={`dot ${cvCameraConnected ? 'online' : 'offline'}`} />
            Camera {cvCameraConnected ? 'connected' : simulationMode && cvConnected ? 'simulated' : 'offline'}
          </span>
          <span className="connection-separator">·</span>
          <span className="connection-item">
            <i className={`dot ${system?.databaseConnected ? 'online' : 'offline'}`} />
            Database {system?.databaseConnected ? 'connected' : 'offline'}
          </span>
        </div>
      </header>

      <main className="bootstrap-main">
        <div className="eyebrow">AUTOMATIC NUMBER PLATE RECOGNITION</div>
        <h1>{section}</h1>
        {section === 'Live Gate' ? (
          <CvEnginePanel
            connected={cvConnected}
            cameraConnected={cvCameraConnected}
            simulationMode={simulationMode}
            modeMessage={modeMessage}
            frame={frame}
            detection={latestDetection}
          />
        ) : (
          <section className="bootstrap-card">
            <div className="bootstrap-icon">T</div>
            <h2>{section} module</h2>
            <p>
              This module will be connected to the existing Rust and SQLite commands in the next UI implementation stage.
              The CV worker continues running and streaming detections in the background.
            </p>
          </section>
        )}
        <section className="runtime-strip">
          <div><span className="health-label">CV WORKER</span><strong className={cvConnected ? 'good' : 'muted'}>{cvConnected ? 'WebSocket connected' : 'Not connected'}</strong></div>
          <div><span className="health-label">PIPELINE MODE</span><strong className="good">{simulationMode ? 'Simulation / Mock' : 'Live YOLO + OCR'}</strong></div>
          <div><span className="health-label">SQLITE</span><strong className={system?.databaseConnected ? 'good' : 'muted'}>{system?.databaseConnected ? 'Connected' : 'Waiting for Tauri runtime'}</strong></div>
          {system?.databasePath && <code className="db-path">{system.databasePath}</code>}
          {backendError && <p className="runtime-note">Backend unavailable: {backendError}</p>}
        </section>
      </main>
    </div>
  );
}

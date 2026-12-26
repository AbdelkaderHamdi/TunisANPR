import { useEffect, useState } from 'react';
import { backend } from './lib/backend';
import type { SystemStatus } from './lib/types';

const sections = ['Live Gate', 'Entry Logs', 'Registry / Whitelist', 'Camera & Settings'] as const;
type Section = (typeof sections)[number];

export default function App() {
  const [section, setSection] = useState<Section>('Live Gate');
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const [backendError, setBackendError] = useState('');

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
            <i className={`dot ${system?.cameraConnected ? 'online' : 'offline'}`} />
            Camera {system?.cameraConnected ? 'connected' : 'offline'}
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
        <section className="bootstrap-card">
          <div className="bootstrap-icon">T</div>
          <h2>TunisANPR foundation initialized</h2>
          <p>
            The Tauri command bridge and local SQLite layer are scaffolded. The Live Gate
            interface and CV sidecar are the next implementation stages.
          </p>
          <div className="health-grid">
            <div>
              <span className="health-label">DATABASE</span>
              <strong className={system?.databaseConnected ? 'good' : 'muted'}>
                {system?.databaseConnected ? 'SQLite ready' : 'Waiting for Tauri runtime'}
              </strong>
            </div>
            <div>
              <span className="health-label">CAMERA</span>
              <strong className={system?.cameraConnected ? 'good' : 'muted'}>
                {system?.cameraConnected ? 'Stream connected' : 'CV worker not connected'}
              </strong>
            </div>
            <div>
              <span className="health-label">MODE</span>
              <strong className="good">{system?.simulationMode ? 'Simulation enabled' : 'Live mode'}</strong>
            </div>
          </div>
          {system?.databasePath && <code className="db-path">{system.databasePath}</code>}
          {backendError && <p className="runtime-note">Backend unavailable: {backendError}</p>}
        </section>
      </main>
    </div>
  );
}

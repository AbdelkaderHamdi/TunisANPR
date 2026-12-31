import type { SystemStatus } from '../lib/types';

export const sections = ['Live Gate', 'Entry Logs', 'Registry / Whitelist', 'Camera & Settings'] as const;
export type Section = (typeof sections)[number];

interface HeaderProps {
  active: Section;
  onNavigate: (section: Section) => void;
  system: SystemStatus | null;
  cvConnected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
}

export default function Header({ active, onNavigate, system, cvConnected, cameraConnected, simulationMode }: HeaderProps) {
  const cameraLabel = cameraConnected ? 'Camera connected' : simulationMode && cvConnected ? 'Simulation active' : 'Camera offline';
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3zM5 13h14M7 17h.01M17 17h.01" /></svg></span>
        <span>TunisANPR</span>
      </div>
      <nav className="topnav" aria-label="Application sections">
        {sections.map((section) => (
          <button
            key={section}
            className={`nav-tab ${active === section ? 'active' : ''}`}
            onClick={() => onNavigate(section)}
            type="button"
          >{section}</button>
        ))}
      </nav>
      <div className="connection-status" aria-label="System connection status">
        <span className="connection-item"><i className={`dot ${cvConnected ? 'online' : 'offline'}`} />{cameraLabel}</span>
        <span className="connection-separator">·</span>
        <span className="connection-item"><i className={`dot ${system?.databaseConnected ? 'online' : 'offline'}`} />Database {system?.databaseConnected ? 'connected' : 'offline'}</span>
      </div>
    </header>
  );
}

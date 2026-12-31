import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import type { CvSettings, CvSettingsInput } from '../lib/types';

interface Props {
  connected: boolean;
  cameraConnected: boolean;
  simulationMode: boolean;
  databaseConnected: boolean;
  notify: (message: string, error?: boolean) => void;
}

const defaults: CvSettings = {
  simulationMode: true,
  autoSimulationFallback: true,
  cameraSource: '0',
  confidenceThreshold: 0.35,
  pythonExecutable: 'python',
  configPath: '',
  databasePath: '',
};

export default function SettingsView({ connected, cameraConnected, simulationMode, databaseConnected, notify }: Props) {
  const [settings, setSettings] = useState<CvSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workerBusy, setWorkerBusy] = useState(false);

  useEffect(() => {
    let active = true;
    backend.getCvSettings().then((result) => { if (active) setSettings(result); })
      .catch((error) => notify(`Could not read CV settings: ${String(error)}`, true))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [notify]);

  const save = async () => {
    setSaving(true);
    const payload: CvSettingsInput = {
      simulationMode: settings.simulationMode,
      autoSimulationFallback: settings.autoSimulationFallback,
      cameraSource: settings.cameraSource,
      confidenceThreshold: settings.confidenceThreshold,
      pythonExecutable: settings.pythonExecutable,
    };
    try {
      const result = await backend.updateCvSettings(payload);
      setSettings(result);
      notify('CV settings saved. Restart the CV worker to apply the changes.');
    } catch (error) { notify(`Could not save CV settings: ${String(error)}`, true); }
    finally { setSaving(false); }
  };

  const startWorker = async () => {
    setWorkerBusy(true);
    try { notify(await backend.startCvWorker()); }
    catch (error) { notify(String(error), true); }
    finally { setWorkerBusy(false); }
  };
  const stopWorker = async () => {
    setWorkerBusy(true);
    try { notify(await backend.stopCvWorker()); }
    catch (error) { notify(String(error), true); }
    finally { setWorkerBusy(false); }
  };

  return (
    <section className="page-view settings-page">
      <div className="page-heading"><div><div className="eyebrow">SYSTEM CONFIGURATION</div><h1>Camera &amp; Settings</h1><p>Configure the local camera source, detection threshold, Python worker and SQLite storage.</p></div></div>
      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-head"><div><h2>Camera &amp; Detection</h2><p>Changes are written to cv_engine/.env.</p></div><span className={`status-pill ${connected ? 'authorized' : 'visitor'}`}>{connected ? 'WORKER ONLINE' : 'WORKER OFFLINE'}</span></div>
          {loading ? <p className="muted">Loading configuration…</p> : <>
            <div className="setting-line"><div><strong>Simulation / Mock Stream</strong><span>Run without a physical camera or trained plate model.</span></div><label className="switch"><input type="checkbox" checked={settings.simulationMode} onChange={(event) => setSettings({ ...settings, simulationMode: event.target.checked })} /><span /></label></div>
            <div className="setting-field"><label htmlFor="cameraSource">Camera source</label><input id="cameraSource" value={settings.cameraSource} onChange={(event) => setSettings({ ...settings, cameraSource: event.target.value })} placeholder="0 or rtsp://user:pass@host/stream" /><small>Use 0 for the default USB webcam, a video path, or an RTSP URL.</small></div>
            <div className="setting-field"><label htmlFor="threshold">Detection confidence threshold <strong>{Math.round(settings.confidenceThreshold * 100)}%</strong></label><input id="threshold" type="range" min="5" max="95" step="5" value={Math.round(settings.confidenceThreshold * 100)} onChange={(event) => setSettings({ ...settings, confidenceThreshold: Number(event.target.value) / 100 })} /><div className="range-limits"><span>5% · More detections</span><span>95% · Stricter</span></div></div>
            <div className="setting-line"><div><strong>Automatic Simulation Fallback</strong><span>Switch to mock stream if camera or model initialization fails.</span></div><label className="switch"><input type="checkbox" checked={settings.autoSimulationFallback} onChange={(event) => setSettings({ ...settings, autoSimulationFallback: event.target.checked })} /><span /></label></div>
            <div className="setting-field"><label htmlFor="pythonExecutable">Python executable</label><input id="pythonExecutable" value={settings.pythonExecutable} onChange={(event) => setSettings({ ...settings, pythonExecutable: event.target.value })} placeholder="python" /><small>Use python or the full path to your project venv Python executable (recommended).</small></div>
            <div className="settings-actions"><button className="primary-button" onClick={() => void save()} disabled={saving || loading}>{saving ? 'Saving…' : 'Save settings'}</button><button className="secondary-button" onClick={() => void startWorker()} disabled={workerBusy || connected}>▶ Start CV worker</button><button className="secondary-button danger-outline" onClick={() => void stopWorker()} disabled={workerBusy}>■ Stop managed worker</button></div>
          </>}
        </section>

        <section className="settings-card">
          <div className="settings-card-head"><div><h2>System Health</h2><p>Live connection and local storage status.</p></div></div>
          <div className="system-health-row"><span><i className={`dot ${connected ? 'online' : 'offline'}`} /> Python WebSocket</span><strong>{connected ? 'Connected · 127.0.0.1:8765' : 'Disconnected'}</strong></div>
          <div className="system-health-row"><span><i className={`dot ${cameraConnected ? 'online' : simulationMode ? 'online' : 'offline'}`} /> Camera pipeline</span><strong>{cameraConnected ? 'Physical camera active' : simulationMode ? 'Simulation mode' : 'Camera unavailable'}</strong></div>
          <div className="system-health-row"><span><i className={`dot ${databaseConnected ? 'online' : 'offline'}`} /> SQLite database</span><strong>{databaseConnected ? 'Connected · embedded / local' : 'Disconnected'}</strong></div>
          <div className="path-block"><label>Database path</label><code>{settings.databasePath || 'Waiting for Tauri runtime'}</code></div>
          <div className="path-block"><label>CV configuration path</label><code>{settings.configPath || 'cv_engine/.env'}</code></div>
          <div className="notice info-notice"><strong>Live ANPR model requirement</strong><span>For real recognition, place your trained plate detector at <code>cv_engine/weights/license_plate.pt</code>. The generic YOLO COCO model does not detect license plates.</span></div>
          <div className="notice warning-notice"><strong>Barrier controller</strong><span>The current barrier response is simulation-only. No physical relay, serial controller or HTTP gate actuator is connected.</span></div>
        </section>
      </div>
    </section>
  );
}

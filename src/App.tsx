import { useCallback, useEffect, useRef, useState } from 'react';
import Header, { type Section } from './components/Header';
import CameraViewport from './components/CameraViewport';
import GateCheckInPanel, { type GateFormState } from './components/GateCheckInPanel';
import LogsView from './components/LogsView';
import RegistryView from './components/RegistryView';
import SettingsView from './components/SettingsView';
import { backend } from './lib/backend';
import { subscribeCvStream, type CvDetection, type CvMessage } from './lib/cvClient';
import type { SystemStatus, VehicleRecord } from './lib/types';
import './styles.css';

const initialForm: GateFormState = {
  plate: '', driverName: '', company: '', phone: '', purpose: '', status: 'VISITOR', direction: 'IN',
};

interface Notice { text: string; error: boolean; }
interface Preview { plate: string; image: string; }

export default function App() {
  const [section, setSection] = useState<Section>('Live Gate');
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const [backendError, setBackendError] = useState('');
  const [cvConnected, setCvConnected] = useState(false);
  const [cameraConnected, setCameraConnected] = useState(false);
  const [simulationMode, setSimulationMode] = useState(true);
  const [modeMessage, setModeMessage] = useState('Starting CV engine connection…');
  const [frame, setFrame] = useState<string | null>(null);
  const [detection, setDetection] = useState<CvDetection | null>(null);
  const [form, setForm] = useState<GateFormState>(initialForm);
  const [lookupLabel, setLookupLabel] = useState('WAITING FOR PLATE');
  const [busy, setBusy] = useState(false);
  const [gateMessage, setGateMessage] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const processedDetection = useRef('');
  const simulationModeRef = useRef(simulationMode);

  useEffect(() => { simulationModeRef.current = simulationMode; }, [simulationMode]);

  const notify = useCallback((text: string, error = false) => setNotice({ text, error }), []);
  const updateForm = useCallback((patch: Partial<GateFormState>) => {
    setForm((current) => ({ ...current, ...patch }));
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await backend.getSystemStatus();
        if (active) { setSystem(result); setBackendError(''); }
      } catch (error) {
        if (active) { setSystem(null); setBackendError(String(error)); }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => subscribeCvStream({
    onConnection: (connected) => {
      setCvConnected(connected);
      if (!connected) {
        setCameraConnected(false);
        void backend.reportCvStatus(false, simulationModeRef.current).catch(() => undefined);
        setModeMessage('CV worker unavailable — start it from Camera & Settings or run npm run cv');
      }
    },
    onMessage: (message: CvMessage) => {
      if (message.type === 'status') {
        setCameraConnected(message.cameraConnected);
        setSimulationMode(message.simulationMode);
        void backend.reportCvStatus(message.cameraConnected, message.simulationMode).catch(() => undefined);
        setModeMessage(message.message);
      } else if (message.type === 'frame') {
        setFrame(message.image_b64);
      } else if (message.type === 'detection') {
        setDetection(message);
      }
    },
  }), []);

  const lookupPlate = useCallback(async (rawPlate: string) => {
    const plate = rawPlate.trim().toUpperCase();
    if (!plate) { setLookupLabel('WAITING FOR PLATE'); return; }
    setLookupLabel('LOOKING UP…');
    try {
      const record: VehicleRecord | null = await backend.lookupPlate(plate);
      if (record) {
        setForm((current) => ({
          ...current, plate, driverName: record.driverName, company: record.company,
          phone: record.phone, purpose: record.defaultPurpose, status: record.status as GateFormState['status'],
        }));
        setLookupLabel(record.status === 'BLOCKED' ? 'BLOCKED' : 'DB MATCH FOUND');
        setGateMessage(record.status === 'BLOCKED' ? 'This plate is blocked in the registry. Approval is disabled.' : 'Registry record loaded. Verify details before approval.');
      } else {
        setForm((current) => ({ ...current, plate, driverName: '', company: '', phone: '', purpose: '', status: 'VISITOR' }));
        setLookupLabel('NEW VISITOR');
        setGateMessage('No registry match. Enter visitor details to create a visitor record.');
      }
    } catch (error) {
      setLookupLabel('LOOKUP ERROR');
      setGateMessage(`Registry lookup failed: ${String(error)}`);
    }
  }, []);

  useEffect(() => {
    if (!detection?.plate?.trim()) return;
    const key = `${detection.track_id}:${detection.plate.trim().toUpperCase()}`;
    if (processedDetection.current === key) return;
    processedDetection.current = key;
    setForm((current) => ({ ...current, plate: detection.plate.toUpperCase() }));
    void lookupPlate(detection.plate);
  }, [detection, lookupPlate]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.error ? 7000 : 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const approve = async () => {
    if (!form.plate.trim() || !form.driverName.trim() || !form.company.trim()) {
      setGateMessage('Plate, driver name and company are required.');
      return;
    }
    if (form.status === 'BLOCKED') {
      setGateMessage('Blocked vehicles cannot be approved.');
      return;
    }
    setBusy(true);
    setGateMessage('Saving access record…');
    let snapshotPath: string | null = null;
    try {
      const detectionMatchesPlate = Boolean(detection?.cropped_plate_b64) &&
        detection!.plate.replace(/\s+/g, '').toUpperCase() === form.plate.replace(/\s+/g, '').toUpperCase();
      if (detectionMatchesPlate && detection?.cropped_plate_b64) {
        try { snapshotPath = await backend.savePlateSnapshot(detection.cropped_plate_b64, form.plate); }
        catch (error) { notify(`Entry will be logged without plate snapshot: ${String(error)}`, true); }
      }
      const matchedConfidence = detectionMatchesPlate ? (detection?.ocr_confidence ?? detection?.confidence ?? null) : null;
      const log = await backend.approveEntry({
        plate: form.plate.trim().toUpperCase(), driverName: form.driverName.trim(),
        company: form.company.trim(), phone: form.phone.trim(), purpose: form.purpose.trim(),
        direction: form.direction, confidence: matchedConfidence,
        gateName: 'Gate 01 — Main Entrance', plateImagePath: snapshotPath, status: form.status,
      });
      let barrierText = `Record #${log.id} saved.`;
      let barrierFailed = false;
      try {
        const barrier = await backend.triggerGateBarrier(form.direction);
        barrierText = barrier.physical
          ? `Record #${log.id} saved. Physical ${form.direction} barrier command accepted.`
          : `Record #${log.id} saved. ${form.direction} barrier acknowledged in simulation; no physical relay is connected.`;
      } catch (error) {
        barrierFailed = true;
        barrierText = `Record #${log.id} saved, but barrier command failed: ${String(error)}`;
      }
      setGateMessage(barrierText);
      notify(barrierText, barrierFailed);
      setLookupLabel('DB MATCH FOUND');
    } catch (error) {
      setGateMessage(String(error));
      notify(`Approval failed: ${String(error)}`, true);
    } finally { setBusy(false); }
  };

  const openSnapshot = async (path: string, plate: string) => {
    try {
      const image = await backend.getPlateSnapshot(path);
      setPreview({ plate, image });
    } catch (error) { notify(`Could not load plate snapshot: ${String(error)}`, true); }
  };

  return (
    <div className="app-shell">
      <Header active={section} onNavigate={setSection} system={system} cvConnected={cvConnected} cameraConnected={cameraConnected} simulationMode={simulationMode} />

      {section === 'Live Gate' ? (
        <main className="live-main">
          <div className="heading">
            <div><div className="eyebrow">Automatic Number Plate Recognition</div><h1>Live Camera</h1></div>
            <div className="time">{new Date().toLocaleDateString()} · GATE 01</div>
          </div>
          <div className="workspace">
            <CameraViewport frame={frame} detection={detection} cvConnected={cvConnected} cameraConnected={cameraConnected} simulationMode={simulationMode} modeMessage={modeMessage} />
            <GateCheckInPanel form={form} onChange={updateForm} detection={detection} lookupLabel={lookupLabel} busy={busy} message={gateMessage} onLookup={() => void lookupPlate(form.plate)} onApprove={() => void approve()} />
          </div>
        </main>
      ) : (
        <main className="section-main">
          {section === 'Entry Logs' && <LogsView onPreview={(path, plate) => void openSnapshot(path, plate)} notify={notify} />}
          {section === 'Registry / Whitelist' && <RegistryView notify={notify} />}
          {section === 'Camera & Settings' && <SettingsView connected={cvConnected} cameraConnected={cameraConnected} simulationMode={simulationMode} databaseConnected={Boolean(system?.databaseConnected)} notify={notify} />}
        </main>
      )}

      {notice && <div className={`toast show ${notice.error ? 'error' : ''}`} role="status">{notice.text}</div>}
      {backendError && <div className="backend-warning">Rust backend unavailable: {backendError}</div>}
      {preview && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(null); }}>
        <section className="snapshot-modal" role="dialog" aria-modal={true} aria-labelledby="snapshot-title">
          <div className="modal-heading"><div><div className="eyebrow">ACCESS LOG SNAPSHOT</div><h2 id="snapshot-title">{preview.plate}</h2></div><button className="icon-button" onClick={() => setPreview(null)} aria-label="Close">×</button></div>
          <img src={`data:image/jpeg;base64,${preview.image}`} alt={`Plate snapshot for ${preview.plate}`} />
        </section>
      </div>}
    </div>
  );
}

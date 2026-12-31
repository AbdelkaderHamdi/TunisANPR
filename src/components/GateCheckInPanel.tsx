import type { GateDirection, VehicleStatus } from '../lib/types';
import type { CvDetection } from '../lib/cvClient';

export interface GateFormState {
  plate: string;
  driverName: string;
  company: string;
  phone: string;
  purpose: string;
  status: VehicleStatus;
  direction: GateDirection;
}

interface Props {
  form: GateFormState;
  onChange: (patch: Partial<GateFormState>) => void;
  detection: CvDetection | null;
  lookupLabel: string;
  busy: boolean;
  message: string;
  onLookup: () => void;
  onApprove: () => void;
}

export default function GateCheckInPanel({ form, onChange, detection, lookupLabel, busy, message, onLookup, onApprove }: Props) {
  const blocked = form.status === 'BLOCKED';
  const confidence = detection?.ocr_confidence ?? detection?.confidence ?? null;
  return (
    <aside className="side-panel" aria-label="Recognition and visitor details">
      <div className="panel-title">
        <span>Gate Check-in</span>
        <span className={`db-tag ${lookupLabel === 'DB MATCH FOUND' ? 'match' : lookupLabel === 'BLOCKED' ? 'blocked' : ''}`}>{lookupLabel}</span>
      </div>

      <div className="detail plate-detail">
        <label htmlFor="plateEdit">Recognized Plate · editable</label>
        <div className="plate-entry">
          {detection?.cropped_plate_b64 ? <img src={`data:image/jpeg;base64,${detection.cropped_plate_b64}`} alt="Detected plate crop" /> : <div className="plate-no-image">NO<br/>CROP</div>}
          <div className="plate"><input id="plateEdit" value={form.plate} onChange={(event) => onChange({ plate: event.target.value.toUpperCase() })} onBlur={onLookup} onKeyDown={(event) => { if (event.key === 'Enter') onLookup(); }} /></div>
          <button type="button" className="icon-button" title="Look up plate in registry" onClick={onLookup}>⌕</button>
        </div>
      </div>

      <div className="detail status-row">
        <label>Vehicle Status</label>
        <span className={`status ${form.status === 'VISITOR' ? 'visitor' : form.status === 'BLOCKED' ? 'unknown' : ''}`}>● {form.status}</span>
      </div>

      <section className="form-section">
        <div className="section-heading"><strong>Driver &amp; Visitor Details</strong></div>
        <div className="fields">
          <div className="field full"><label htmlFor="driverName">Driver Full Name</label><input id="driverName" value={form.driverName} onChange={(event) => onChange({ driverName: event.target.value })} placeholder="Enter driver's full name" /></div>
          <div className="field full"><label htmlFor="company">Company / Organization</label><input id="company" value={form.company} onChange={(event) => onChange({ company: event.target.value })} placeholder="Enter company or organization" /></div>
          <div className="field full"><label htmlFor="phone">National ID / Phone</label><input id="phone" value={form.phone} onChange={(event) => onChange({ phone: event.target.value })} placeholder="+216 ..." /></div>
          <div className="field full"><label htmlFor="purpose">Visit Purpose / Notes</label><input id="purpose" value={form.purpose} onChange={(event) => onChange({ purpose: event.target.value })} placeholder="e.g. Delivery - Gate 01" /></div>
        </div>
      </section>

      <div className="gate-meta-grid">
        <div className="field">
          <label>OCR Confidence</label>
          <div className="confidence"><strong>{confidence === null ? '—' : `${confidence.toFixed(1)}%`}</strong><span className="bar"><i style={{ width: `${confidence ?? 0}%` }} /></span></div>
        </div>
        <div className="field"><label>Last Detection</label><strong className="detected-time">{detection ? new Date(detection.timestamp).toLocaleTimeString() : '--:--:--'}</strong></div>
      </div>

      <div className="direction-row">
        <label>Gate Direction</label>
        <div className="direction-toggle" role="group" aria-label="Gate direction">
          <button type="button" className={form.direction === 'IN' ? 'selected in' : ''} onClick={() => onChange({ direction: 'IN' })}>IN</button>
          <button type="button" className={form.direction === 'OUT' ? 'selected out' : ''} onClick={() => onChange({ direction: 'OUT' })}>OUT</button>
        </div>
      </div>
      {message && <div className="inline-message" role="status">{message}</div>}
      <button className="approve" type="button" onClick={onApprove} disabled={busy || blocked || !form.plate.trim() || !form.driverName.trim() || !form.company.trim()}>
        {busy ? 'Saving entry…' : blocked ? 'Vehicle blocked — approval disabled' : '✓ Approve & Log Entry'}
      </button>
    </aside>
  );
}

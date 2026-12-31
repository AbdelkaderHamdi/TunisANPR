import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import type { VehicleRecord, VehicleStatus } from '../lib/types';

interface Props { notify: (message: string, error?: boolean) => void; }
interface EditableVehicle {
  plate: string; driverName: string; company: string; phone: string; defaultPurpose: string; status: VehicleStatus;
}
const blankVehicle: EditableVehicle = { plate: '', driverName: '', company: '', phone: '', defaultPurpose: '', status: 'AUTHORIZED' };

export default function RegistryView({ notify }: Props) {
  const [rows, setRows] = useState<VehicleRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<EditableVehicle | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try { setRows(await backend.getRegistry({ search, status: statusFilter || undefined })); }
    catch (error) { notify(`Could not load registry: ${String(error)}`, true); }
  };
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 200); return () => window.clearTimeout(timer); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [search, statusFilter]);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await backend.upsertVehicle(editing);
      notify(`Registry record saved for ${editing.plate.toUpperCase()}.`);
      setEditing(null);
      await load();
    } catch (error) { notify(`Registry save failed: ${String(error)}`, true); }
    finally { setSaving(false); }
  };

  const remove = async (plate: string) => {
    if (!window.confirm(`Delete ${plate} from the registry? Historical access logs will be preserved.`)) return;
    try { await backend.deleteVehicle(plate); notify(`${plate} removed from the registry.`); await load(); }
    catch (error) { notify(`Could not delete vehicle: ${String(error)}`, true); }
  };

  return (
    <section className="page-view">
      <div className="page-heading"><div><div className="eyebrow">VEHICLE DATABASE</div><h1>Registry / Whitelist</h1><p>Manage authorized vehicles, staff, recurring visitors and blocked plates.</p></div><button className="primary-button" type="button" onClick={() => setEditing({ ...blankVehicle })}>＋ Add vehicle</button></div>
      <div className="filter-bar"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search plate, driver, company or phone…" /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="AUTHORIZED">Authorized</option><option value="VISITOR">Visitor</option><option value="BLOCKED">Blocked</option></select><span className="result-count">{rows.length} vehicles</span></div>
      <div className="table-card"><div className="table-scroll"><table>
        <thead><tr><th>Plate</th><th>Driver</th><th>Company</th><th>Phone / ID</th><th>Default purpose</th><th>Status</th><th>Updated</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.plate}><td><span className="mono plate-chip">{row.plate}</span></td><td>{row.driverName || '—'}</td><td>{row.company || '—'}</td><td>{row.phone || '—'}</td><td>{row.defaultPurpose || '—'}</td><td><span className={`status-pill ${row.status.toLowerCase()}`}>{row.status}</span></td><td className="mono">{row.updatedAt}</td><td className="actions-cell"><button className="text-button" onClick={() => setEditing({ plate: row.plate, driverName: row.driverName, company: row.company, phone: row.phone, defaultPurpose: row.defaultPurpose, status: row.status })}>Edit</button><button className="text-button danger" onClick={() => void remove(row.plate)}>Delete</button></td></tr>)}
        {rows.length === 0 && <tr><td colSpan={8} className="empty-cell">No registry vehicles found.</td></tr>}</tbody>
      </table></div></div>

      {editing && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}>
        <section className="edit-modal" role="dialog" aria-modal={true} aria-labelledby="vehicle-dialog-title">
          <div className="modal-heading"><div><div className="eyebrow">REGISTRY RECORD</div><h2 id="vehicle-dialog-title">{rows.some((row) => row.plate === editing.plate) ? 'Edit vehicle' : 'Add vehicle'}</h2></div><button className="icon-button" onClick={() => setEditing(null)} aria-label="Close">×</button></div>
          <div className="modal-fields">
            <label>License plate<input value={editing.plate} disabled={rows.some((row) => row.plate === editing.plate)} onChange={(event) => setEditing({ ...editing, plate: event.target.value.toUpperCase() })} placeholder="214 TN 8492" /></label>
            <label>Driver full name<input value={editing.driverName} onChange={(event) => setEditing({ ...editing, driverName: event.target.value })} /></label>
            <label>Company / organization<input value={editing.company} onChange={(event) => setEditing({ ...editing, company: event.target.value })} /></label>
            <label>Phone / National ID<input value={editing.phone} onChange={(event) => setEditing({ ...editing, phone: event.target.value })} /></label>
            <label>Default purpose<input value={editing.defaultPurpose} onChange={(event) => setEditing({ ...editing, defaultPurpose: event.target.value })} /></label>
            <label>Vehicle status<select value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value as VehicleStatus })}><option value="AUTHORIZED">AUTHORIZED</option><option value="VISITOR">VISITOR</option><option value="BLOCKED">BLOCKED</option></select></label>
          </div>
          <div className="modal-actions"><button className="secondary-button" onClick={() => setEditing(null)}>Cancel</button><button className="primary-button" disabled={saving || !editing.plate.trim() || !editing.driverName.trim() || !editing.company.trim()} onClick={() => void save()}>{saving ? 'Saving…' : 'Save record'}</button></div>
        </section>
      </div>}
    </section>
  );
}

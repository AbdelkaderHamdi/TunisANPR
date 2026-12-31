import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import type { AccessLog, GateDirection } from '../lib/types';

interface Props {
  onPreview: (path: string, plate: string) => void;
  notify: (message: string, error?: boolean) => void;
}

export default function LogsView({ onPreview, notify }: Props) {
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<'' | GateDirection>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const result = await backend.getLogs({ search, direction: direction || undefined, fromDate: fromDate || undefined, toDate: toDate || undefined, limit: 500 });
      setLogs(result);
    } catch (error) { notify(`Could not load entry logs: ${String(error)}`, true); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 250);
    return () => window.clearTimeout(timer);
    // Loading is intentionally driven by filter values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, direction, fromDate, toDate]);

  const exportCsv = async () => {
    try {
      const result = await backend.exportLogsCsv({ search, direction: direction || undefined, fromDate: fromDate || undefined, toDate: toDate || undefined });
      notify(`Exported ${result.rowsExported} rows to ${result.path}`);
    } catch (error) { notify(`CSV export failed: ${String(error)}`, true); }
  };

  return (
    <section className="page-view">
      <div className="page-heading"><div><div className="eyebrow">GATE ACTIVITY</div><h1>Entry Logs</h1><p>Search and review approved vehicle movements stored in the local SQLite database.</p></div><button className="primary-button" type="button" onClick={() => void exportCsv()}>↓ Export CSV</button></div>
      <div className="filter-bar">
        <input aria-label="Search logs" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search plate, driver or company…" />
        <select aria-label="Direction filter" value={direction} onChange={(event) => setDirection(event.target.value as '' | GateDirection)}><option value="">All directions</option><option value="IN">IN</option><option value="OUT">OUT</option></select>
        <label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        <label>To <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
        <span className="result-count">{loading ? 'Loading…' : `${logs.length} records`}</span>
      </div>
      <div className="table-card">
        <div className="table-scroll">
          <table>
            <thead><tr><th>Plate</th><th>Driver</th><th>Company</th><th>Purpose</th><th>Direction</th><th>Confidence</th><th>Gate</th><th>Date / Time</th><th>Snapshot</th></tr></thead>
            <tbody>
              {logs.map((log) => <tr key={log.id}>
                <td><span className="mono plate-chip">{log.plate}</span></td><td>{log.driverName}</td><td>{log.company}</td><td>{log.purpose || '—'}</td>
                <td><span className={`direction-badge ${log.direction === 'IN' ? 'in' : 'out'}`}>{log.direction}</span></td>
                <td className="mono">{log.confidence == null ? '—' : `${log.confidence.toFixed(1)}%`}</td><td>{log.gateName}</td><td className="mono date-cell">{new Date(log.createdAt.replace(' ', 'T') + (log.createdAt.includes('Z') ? '' : 'Z')).toLocaleString()}</td>
                <td>{log.plateImagePath ? <button className="text-button" type="button" onClick={() => onPreview(log.plateImagePath!, log.plate)}>View</button> : <span className="muted">—</span>}</td>
              </tr>)}
              {!loading && logs.length === 0 && <tr><td colSpan={9} className="empty-cell">No access records match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

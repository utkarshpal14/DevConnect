import React, { useEffect, useState } from 'react';
import { getCodingProfiles, saveCodingProfiles, syncCodingProfiles } from './studentService.js';
const names = { leetcode: 'LeetCode', codeforces: 'Codeforces', github: 'GitHub' };
export function CodingStats({ profiles = {} }) {
  return <div>{Object.entries(names).map(([k, name]) => { const p = profiles?.[k]; return p?.username ? <div key={k} style={{margin:'12px 0'}}><strong>{name}: @{p.username}</strong><div>{p.status === 'synced' ? 'Source synced' : p.status || 'Pending'} · Ownership not verified</div>{Object.entries(p.stats || {}).map(([key, value]) => <div key={key}>{key.replace(/([A-Z])/g, ' $1')}: {value ?? 'Unavailable'}</div>)}{p.lastSyncedAt && <small>Last successful sync: {new Date(p.lastSyncedAt).toLocaleString()}</small>}</div> : null; })}</div>;
}
export default function CodingProfiles() {
  const [profiles, setProfiles] = useState({});
  const [handles, setHandles] = useState({leetcode:'',codeforces:'',github:''});
  const [busy, setBusy] = useState(true); const [error, setError] = useState('');
  useEffect(() => { getCodingProfiles().then(p => {setProfiles(p || {}); setHandles(Object.fromEntries(Object.keys(names).map(k => [k,p?.[k]?.username || ''])));}).catch(e => setError(e.message)).finally(() => setBusy(false)); }, []);
  async function run(fn) { setBusy(true); setError(''); try { setProfiles(await fn()); } catch(e) { setError(e.message); } finally { setBusy(false); } }
  return <section className="panel collection-panel"><h3>Live Coding Profiles</h3><p>Public statistics refresh daily while the backend is running. Clear a username to disconnect.</p><form className="stack-form" onSubmit={e => {e.preventDefault(); run(() => saveCodingProfiles(handles));}}>{Object.entries(names).map(([k,name]) => <label key={k}>{name}<input value={handles[k]} onChange={e => setHandles({...handles,[k]:e.target.value})} placeholder={`${name} username`} disabled={busy}/></label>)}<button className="secondary-button" disabled={busy}>Save and sync</button><button type="button" className="secondary-button" disabled={busy} onClick={() => run(syncCodingProfiles)}>Sync now</button></form>{busy && <p>Loading or syncing…</p>}{error && <p role="alert">{error}</p>}<CodingStats profiles={profiles}/></section>;
}

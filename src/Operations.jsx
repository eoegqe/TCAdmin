import React, { useEffect, useState } from "react";
import { AlertCircle, RefreshCw, ShieldCheck } from "lucide-react";

const roles = { 2: "Support", 3: "Admin", 4: "Co-owner" };
const statuses = ["investigating", "identified", "monitoring", "resolved"];

export function PermissionEditor({ request }) {
  const [data, setData] = useState(null);
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try { setData(await request("/api/admin/permissions")); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  useEffect(() => { load(); }, []);

  async function change(capability, restricted) {
    const userId = Number(accountId);
    setBusy(true);
    setError("");
    try {
      await request("/api/admin/permissions", { method: "PATCH", body: JSON.stringify({ user_id: userId, capability, restricted }) });
      setData(previous => ({
        ...previous,
        restrictions: [
          ...previous.restrictions.filter(item => item.user_id !== userId || item.capability !== capability),
          ...(restricted ? [{ user_id: userId, capability }] : [])
        ]
      }));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const account = data?.accounts.find(item => item.id === Number(accountId));
  return <section className="tcadmin-panel">
    <div className="tcadmin-panel-title">
      <div><ShieldCheck size={19} /><div><h2>Permission editor</h2><p>Control which TCAdmin actions a staff account can use within its assigned role.</p></div></div>
      <button type="button" className="tcadmin-refresh" disabled={busy} onClick={load}><RefreshCw size={14} /> Refresh</button>
    </div>
    <div style={{ padding: 20 }}>
      {error && <p role="alert" className="tcadmin-error">{error}</p>}
      {data && <>
        <label htmlFor="permission-account">Staff account</label>{" "}
        <select id="permission-account" value={accountId} onChange={event => setAccountId(event.target.value)} disabled={busy}>
          <option value="">Choose a staff account</option>
          {data.accounts.map(item => <option key={item.id} value={item.id}>@{item.username} · {roles[item.role]}</option>)}
        </select>
        {account && <ul>
          {Object.entries(data.capabilities).filter(([, capability]) => capability.minimum <= account.role).map(([id, capability]) => {
            const restricted = data.restrictions.some(item => item.user_id === account.id && item.capability === id);
            return <li key={id}>
              <label><input type="checkbox" checked={!restricted} disabled={busy} onChange={() => change(id, !restricted)} /> {capability.label}</label>
            </li>;
          })}
        </ul>}
      </>}
    </div>
  </section>;
}

export function IncidentManager({ request }) {
  const [incidents, setIncidents] = useState([]);
  const [details, setDetails] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(id) {
    const list = await request("/api/admin/incidents");
    setIncidents(list.incidents);
    if (id) setDetails(await request("/api/admin/incidents?id=" + encodeURIComponent(id)));
  }

  async function refresh(id) {
    setBusy(true);
    setError("");
    try { await load(id); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  useEffect(() => { refresh(); }, []);

  async function submit(event, current) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const body = current ? { ...fields, id: current.id, version: current.version } : fields;
    setBusy(true);
    setError("");
    try {
      const result = await request("/api/admin/incidents", { method: current ? "PATCH" : "POST", body: JSON.stringify(body) });
      form.reset();
      await load(current?.id || result.id);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="tcadmin-panel">
    <div className="tcadmin-panel-title">
      <div><AlertCircle size={19} /><div><h2>Incident manager</h2><p>Track service disruptions and record status updates.</p></div></div>
      <button type="button" className="tcadmin-refresh" disabled={busy} onClick={() => refresh(details?.incident.id)}><RefreshCw size={14} /> Refresh</button>
    </div>
    <div style={{ padding: 20 }}>
      {error && <p role="alert" className="tcadmin-error">{error}</p>}
      <form onSubmit={event => submit(event)}>
        <h3>New incident</h3>
        <p><label>Service <input name="service" required maxLength={80} /></label></p>
        <p><label>Title <input name="title" required maxLength={140} /></label></p>
        <p><label>Severity <select name="severity"><option value="minor">Minor</option><option value="major">Major</option><option value="critical">Critical</option></select></label></p>
        <p><label>Initial update <textarea name="message" required maxLength={3000} /></label></p>
        <button className="tcadmin-save" disabled={busy}>Create incident</button>
      </form>
      <h3>Recent incidents</h3>
      {!incidents.length && !busy && <p>No incidents recorded.</p>}
      <ul>{incidents.map(item => <li key={item.id}><button type="button" className="tcadmin-secondary" disabled={busy} onClick={() => refresh(item.id)}>{item.service} · {item.title} · {item.status}</button></li>)}</ul>
      {details && <article>
        <h3>{details.incident.title}</h3>
        <p>{details.incident.service} · {details.incident.severity} · {details.incident.status}</p>
        {details.incident.status !== "resolved" && <form key={details.incident.id + ":" + details.incident.version} onSubmit={event => submit(event, details.incident)}>
          <p><label>Status <select name="status" defaultValue={details.incident.status}>{statuses.map(status => <option value={status} key={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}</select></label></p>
          <p><label>Update <textarea name="message" required maxLength={3000} /></label></p>
          <button className="tcadmin-save" disabled={busy}>Publish update</button>
        </form>}
        <h4>Update history</h4>
        <ol>{details.updates.map(item => <li key={item.version}><strong>{item.status}</strong> · <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time><p style={{ whiteSpace: "pre-wrap" }}>{item.message}</p></li>)}</ol>
      </article>}
    </div>
  </section>;
}

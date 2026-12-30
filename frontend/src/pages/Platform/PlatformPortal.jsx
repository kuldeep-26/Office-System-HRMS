import { useEffect, useState } from "react";
import { platformApi, platformToken, savePlatformToken, clearPlatformToken } from "../../services/platformService";
import "./platform.css";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DEFAULT_ORG = { name: "", slug: "", timezone: "Asia/Kolkata", currency: "INR", working_days: DAYS.slice(0, 5) };
const EMPTY_ADMIN = { full_name: "", email: "", password: "" };

function Status({ value }) {
  return <span className={"pp-status " + (value === "active" ? "pp-active" : "pp-inactive")}>{value === "active" ? "Active" : "Inactive"}</span>;
}

function OrganizationForm({ organization, busy, onSave, onClose }) {
  const [form, setForm] = useState(() => organization ? {
    name: organization.name, slug: organization.slug, timezone: organization.timezone,
    currency: organization.currency, working_days: organization.working_days,
  } : { ...DEFAULT_ORG });
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  return (
    <form className="pp-panel pp-form" onSubmit={(event) => {
      event.preventDefault();
      onSave({ ...form, name: form.name.trim(), slug: form.slug.trim().toLowerCase(), currency: form.currency.toUpperCase(), timezone: form.timezone.trim() });
    }}>
      <div className="pp-panel-head"><h2>{organization ? "Edit organization" : "New organization"}</h2><button type="button" onClick={onClose} disabled={busy}>Cancel</button></div>
      <div className="pp-fields">
        <label>Organization name<input required minLength={2} maxLength={100} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label>Slug<input required minLength={3} maxLength={50} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="acme-india" value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} /></label>
        <label>Timezone<input required placeholder="Asia/Kolkata" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} /></label>
        <label>Currency<input required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={form.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} /></label>
      </div>
      <fieldset><legend>Working days</legend><div className="pp-days">
        {DAYS.map((day) => <label className="pp-day" key={day}><input type="checkbox" checked={form.working_days.includes(day)} onChange={(event) => set("working_days", DAYS.filter((d) => d === day ? event.target.checked : form.working_days.includes(d)))} />{day.slice(0, 3)}</label>)}
      </div></fieldset>
      <button type="submit" className="pp-primary" disabled={busy || !form.working_days.length}>{busy ? "Saving…" : "Save organization"}</button>
    </form>
  );
}

function AdminForm({ busy, onSave, onClose }) {
  const [form, setForm] = useState(EMPTY_ADMIN);
  return <form className="pp-form pp-admin-form" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
    <h3>Create organization administrator</h3>
    <div className="pp-fields">
      <label>Full name<input required minLength={2} maxLength={100} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></label>
      <label>Email address<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label>Initial password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
    </div>
    <p className="pp-muted">Use a unique initial password. Share it privately and ask the administrator to change it immediately.</p>
    <div className="pp-actions"><button type="submit" className="pp-primary" disabled={busy}>Create admin</button><button type="button" onClick={onClose} disabled={busy}>Cancel</button></div>
  </form>;
}

function AdminPanel({ org, busy, run, reload, onClose, notify }) {
  const [admins, setAdmins] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    platformApi.admins(org.id, controller.signal).then((items) => {
      if (!controller.signal.aborted) { setAdmins(items); setError(""); }
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [org.id, reload]);

  return <section className="pp-panel">
    <div className="pp-panel-head"><div><h2>{org.name}</h2><p className="pp-muted">Organization administrators · <Status value={org.status} /></p></div><button onClick={onClose} disabled={busy}>Close</button></div>
    <div className="pp-org-id"><span>Organization login ID</span><code>{org.organization_code || org.id}</code><button onClick={async () => {
      try { await navigator.clipboard.writeText(org.organization_code || org.id); notify("Organization ID copied."); }
      catch { notify("Copy unavailable. Select and copy the displayed ID."); }
    }}>Copy ID</button></div>
    <div className="pp-panel-head"><h3>Administrator accounts</h3><button className="pp-primary" disabled={busy || org.status !== "active" || creating} onClick={() => setCreating(true)}>+ Add admin</button></div>
    {creating && <AdminForm busy={busy} onClose={() => setCreating(false)} onSave={(body) => run(async () => {
      await platformApi.createAdmin(org.id, body); setCreating(false);
    }, "Administrator created.")} />}
    {error ? <p role="alert" className="pp-error">{error}</p> : admins === null ? <p>Loading administrators…</p> : admins.length === 0 ? <p className="pp-empty">No organization administrators yet.</p> :
      <div className="pp-table-wrap"><table><thead><tr><th>Name / email</th><th>User ID</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {admins.map((admin) => <tr key={admin.id}>
          <td><strong>{admin.full_name}</strong><small>{admin.email}</small></td><td><code>{admin.public_code || admin.id}</code></td><td><Status value={admin.status} /></td>
          <td><button disabled={busy || admin.role_ids.length !== 1} onClick={() => {
            const next = admin.status === "active" ? "inactive" : "active";
            if (window.confirm(`${next === "inactive" ? "Disable" : "Enable"} ${admin.email}?`)) run(() => platformApi.adminStatus(org.id, admin.id, next), "Administrator status updated.");
          }}>{admin.status === "active" ? "Disable" : "Enable"}</button></td>
        </tr>)}
      </tbody></table></div>}
  </section>;
}

export default function PlatformPortal() {
  const [theme, setTheme] = useState(() => localStorage.getItem("hrms-platform-theme") || "light");
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(platformToken()));
  const [login, setLogin] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [section, setSection] = useState("overview");
  const [summary, setSummary] = useState(null);
  const [result, setResult] = useState(null);
  const [readError, setReadError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => { localStorage.setItem("hrms-platform-theme", theme); }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    const expire = () => {
      clearPlatformToken(); setAdmin(null); setChecking(false); setSummary(null); setResult(null); setEditor(null); setSelected(null); setNotice("");
      setError("Session expired or access was denied. Please sign in again.");
    };
    window.addEventListener("hrms-platform-expired", expire);
    if (platformToken()) platformApi.session(controller.signal).then((data) => {
      if (!controller.signal.aborted) setAdmin(data);
    }).catch((err) => {
      if (!controller.signal.aborted) { clearPlatformToken(); setError(err.message); }
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => { controller.abort(); window.removeEventListener("hrms-platform-expired", expire); };
  }, []);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    platformApi.summary(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSummary(data);
    }).catch((err) => { if (!controller.signal.aborted) setReadError(err.message); });
    return () => controller.abort();
  }, [admin, reload]);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    platformApi.organizations({ search, state, page }, controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setResult(data);
        if (page > 1 && data.items.length === 0) setPage(Math.max(1, Math.ceil(data.total / 10)));
      }
    }).catch((err) => { if (!controller.signal.aborted) setReadError(err.message); });
    return () => controller.abort();
  }, [admin, search, state, page, reload]);

  const signOut = () => {
    clearPlatformToken(); setAdmin(null); setSummary(null); setResult(null); setEditor(null); setSelected(null);
    setError(""); setNotice(""); setReadError(""); setLogin({ email: "", password: "" });
  };
  const run = async (action, message) => {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(message); setReadError(""); setReload((n) => n + 1); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const toggleTheme = () => setTheme((old) => old === "dark" ? "light" : "dark");
  const switchSection = (next) => { setSection(next); setEditor(null); setSelected(null); setError(""); setNotice(""); };
  const refresh = () => { setReadError(""); setReload((n) => n + 1); };
  const signIn = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const data = await platformApi.login(login);
      if (data?.admin?.role !== "super_admin" || !data.access_token) throw new Error("Super administrator account required.");
      savePlatformToken(data.access_token); setAdmin(data.admin); setLogin({ email: "", password: "" });
      setSection("overview"); setPage(1); setState(""); setSearch(""); setSearchInput(""); setReadError("");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  if (!admin) return <div className="platform-portal pp-login" data-pp-theme={theme}>
    <div className="pp-login-top"><a href={window.location.pathname}>← Organization admin</a><button onClick={toggleTheme}>{theme === "dark" ? "Light mode" : "Dark mode"}</button></div>
    <section className="pp-login-card">
      <div className="pp-logo">H</div><h1>Platform administration</h1><p className="pp-muted">Sign in with your super administrator account.</p>
      {checking ? <p>Checking session…</p> : <form className="pp-form" onSubmit={signIn}>
        <label>Email address<input type="email" autoComplete="username" required value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} /></label>
        {error && <p className="pp-error" role="alert">{error}</p>}
        <button className="pp-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>}
      <a href={window.location.pathname}>Account recovery via organization login</a>
    </section>
  </div>;

  const stats = [
    ["Organizations", summary?.organizations, "All registered companies"],
    ["Active companies", summary?.active_organizations, "Operational organizations"],
    ["Suspended companies", summary?.inactive_organizations, "Access disabled"],
    ["Employees", summary?.employees, "All employee records"],
    ["Organization admins", summary?.organization_admins, "All administrator accounts"],
  ];
  return <div className="platform-portal pp-shell" data-pp-theme={theme}>
    <aside className="pp-sidebar"><div className="pp-brand"><div className="pp-logo">H</div><div><strong>Office HRMS</strong><small>Platform console</small></div></div>
      <nav aria-label="Platform navigation">
        <button className={section === "overview" ? "pp-nav-active" : ""} onClick={() => switchSection("overview")} disabled={busy}>Overview</button>
        <button className={section === "organizations" ? "pp-nav-active" : ""} onClick={() => switchSection("organizations")} disabled={busy}>Organizations</button>
      </nav>
      <a href={window.location.pathname}>Organization portal ↗</a>
    </aside>
    <main className="pp-main">
      <header className="pp-header"><div><strong>Platform / {section === "overview" ? "Overview" : "Organizations"}</strong></div><div className="pp-actions"><div className="pp-identity"><strong>{admin.full_name}</strong><small>{admin.email}</small></div><button onClick={toggleTheme}>{theme === "dark" ? "Light" : "Dark"}</button><button onClick={signOut} disabled={busy}>Sign out</button></div></header>
      <div className="pp-content">
        <div className="pp-heading"><div><h1>{section === "overview" ? "Platform overview" : "Organizations"}</h1><p className="pp-muted">{section === "overview" ? "Monitor companies and administrator accounts." : "Manage company configuration and access."}</p></div><div className="pp-actions"><button onClick={refresh} disabled={busy}>Refresh</button><button className="pp-primary" disabled={busy} onClick={() => { switchSection("organizations"); setEditor({ mode: "create" }); }}>+ New organization</button></div></div>
        {notice && <p role="status" className="pp-success">{notice}</p>}
        {(error || readError) && <p role="alert" className="pp-error">{error || readError}</p>}
        {section === "overview" && <div className="pp-stats">{stats.map(([name, value, description]) => <div className="pp-panel pp-stat" key={name}><p>{name}</p><strong>{value ?? "—"}</strong><small>{description}</small></div>)}</div>}
        {editor && <OrganizationForm key={editor.org?.id || "new"} organization={editor.org} busy={busy} onClose={() => setEditor(null)} onSave={(body) => run(async () => {
          if (editor.mode === "create") await platformApi.createOrganization(body);
          else {
            const updated = await platformApi.updateOrganization(editor.org.id, body);
            setSelected((old) => old?.id === updated.id ? updated : old);
          }
          setEditor(null);
        }, "Organization saved.")} />}
        <section className="pp-panel">
          <div className="pp-panel-head"><h2>Organization directory</h2><span className="pp-muted">{result?.total ?? "—"} results</span></div>
          <form className="pp-filters" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
            <input aria-label="Search organizations" placeholder="Search name, slug or ID" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
            <select aria-label="Filter status" value={state} onChange={(e) => { setState(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Suspended</option></select>
            <button type="submit">Search</button><button type="button" onClick={() => { setSearchInput(""); setSearch(""); setState(""); setPage(1); }}>Clear</button>
          </form>
          {!result ? <p className="pp-empty">Loading organizations…</p> : result.items.length === 0 ? <p className="pp-empty">No organizations match your search.</p> :
          <div className="pp-table-wrap"><table><thead><tr><th>Company</th><th>Organization ID</th><th>Status</th><th>Currency</th><th>Actions</th></tr></thead><tbody>
            {result.items.map((org) => <tr key={org.id}><td><strong>{org.name}</strong><small>{org.slug} · {org.timezone}</small></td><td><code>{org.organization_code || org.id}</code></td><td><Status value={org.status} /></td><td>{org.currency}</td>
              <td><div className="pp-actions"><button disabled={busy} onClick={() => { setSelected(org); setEditor(null); }}>Admins</button><button disabled={busy} onClick={() => { setEditor({ mode: "edit", org }); setSelected(null); }}>Edit</button><button disabled={busy} className={org.status === "active" ? "pp-danger" : ""} onClick={() => {
                const next = org.status === "active" ? "inactive" : "active";
                if (window.confirm(next === "inactive" ? `Suspend ${org.name}? Organization users will lose access to protected APIs.` : `Reactivate ${org.name}?`)) run(async () => {
                  const updated = await platformApi.organizationStatus(org.id, next);
                  setSelected((old) => old?.id === updated.id ? updated : old);
                }, "Organization status updated.");
              }}>{org.status === "active" ? "Suspend" : "Activate"}</button></div></td>
            </tr>)}
          </tbody></table></div>}
          <div className="pp-pagination"><button disabled={page <= 1 || busy} onClick={() => setPage((n) => n - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil((result?.total ?? 0) / 10))}</span><button disabled={!result || page * 10 >= result.total || busy} onClick={() => setPage((n) => n + 1)}>Next</button></div>
        </section>
        {selected && <AdminPanel key={selected.id} org={selected} busy={busy} run={run} reload={reload} onClose={() => setSelected(null)} notify={setNotice} />}
      </div>
    </main>
  </div>;
}

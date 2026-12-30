import { useEffect, useRef, useState } from "react";
import DataTable from "./DataTable";
import Pagination from "./Pagination";
import SearchBar from "./SearchBar";
import StatusBadge from "./StatusBadge";
import ErrorMessage from "./ErrorMessage";
import Modal from "./Modal";
import { apiRequest, buildQueryString } from "../../services/api";
import { getRecordId } from "../../utils/formatters";

const CONFIG = {
  department: { title: "Departments", unit: "department", key: "department_name", path: "/departments/", ref: "department_id", description: "Manage business units, employee allocation and linked designations.", fields: [["department_name", "Department name", 100], ["description", "Description", 500, "textarea"]] },
  designation: { title: "Designations", unit: "designation", key: "designation_name", path: "/designations/", ref: "designation_id", description: "Manage job titles and department associations.", fields: [["designation_name", "Designation name", 100], ["department_id", "Department", 0, "department"], ["description", "Description", 500, "textarea"]] },
  branch: { title: "Branches", unit: "branch", key: "branch_name", path: "/branches/", ref: "branch_id", description: "Manage office locations, addresses and employee allocation.", fields: [["branch_name", "Branch name", 100], ["city", "City", 100], ["state", "State / region", 100], ["country", "Country", 100], ["postal_code", "Postal code", 20], ["address", "Street address", 500, "textarea"]] },
};
const PAGE_SIZE = 10;
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: 12 };
const PANEL = { padding: 16, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface-alt)", minWidth: 0 };
const MUTED = { color: "var(--text-muted)", fontSize: 12 };
const WRAP = { overflowWrap: "anywhere", minWidth: 0 };
const EMPTY = { rows: [], employees: [], departments: [], designations: [] };

function readUser() {
  try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); } catch { return null; }
}
function capitalize(value) { return value.charAt(0).toUpperCase() + value.slice(1); }
function employeeName(row) { return [row.full_name, row.employee_code].filter(Boolean).join(" · ") || getRecordId(row); }
function locationLabel(row) { return [row.city, row.state, row.country].filter(Boolean).join(", ") || "Location not specified"; }
function dateSuffix() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
function countsFor(rows, key) {
  const counts = new Map();
  for (const row of rows) {
    const id = row[key];
    if (!id) continue;
    const count = counts.get(id) || { total: 0, active: 0 };
    counts.set(id, { total: count.total + 1, active: count.active + Number(row.status === "active") });
  }
  return counts;
}
function formPayload(kind, form, original, departments) {
  const cfg = CONFIG[kind];
  const name = String(form[cfg.key] || "").trim();
  if (name.length < 2 || name.length > 100) throw new Error("Enter a name between 2 and 100 characters.");
  const payload = { [cfg.key]: name };
  for (const [key, label, max, type] of cfg.fields) {
    if (key === cfg.key) continue;
    const value = String(form[key] || "").trim();
    if (type === "department") {
      // Updating an unrelated field must not revalidate an unchanged inactive department.
      if (original && value === String(original.department_id || "")) continue;
      if (value && !departments.some((row) => getRecordId(row) === value && row.status === "active")) throw new Error("Choose an active department or leave it unassigned.");
      payload[key] = value || null;
    } else {
      if (value.length > max) throw new Error(label + " is too long.");
      payload[key] = value || null;
    }
  }
  return payload;
}
function settingsPayload(form) {
  const name = String(form.name || "").trim(), timezone = String(form.timezone || "").trim(), currency = String(form.currency || "").trim().toUpperCase();
  if (name.length < 2 || name.length > 100) throw new Error("Enter an organization name between 2 and 100 characters.");
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Enter a three-letter currency code.");
  if (!timezone) throw new Error("Enter a valid IANA timezone.");
  try { new Intl.DateTimeFormat("en-IN", { timeZone: timezone }).format(); } catch { throw new Error("Enter a valid IANA timezone, e.g. Asia/Kolkata."); }
  if (!Array.isArray(form.working_days) || !form.working_days.length || form.working_days.some((day) => !WEEKDAYS.includes(day))) throw new Error("Select at least one valid working day.");
  if (new Set(form.working_days).size !== form.working_days.length) throw new Error("Working days cannot contain duplicates.");
  return { name, timezone, currency, working_days: WEEKDAYS.filter((day) => form.working_days.includes(day)) };
}
async function readAll(path, signal) {
  const result = new Map();
  for (let skip = 0; skip <= 5000; skip += 100) {
    const rows = await apiRequest(path + buildQueryString({ skip, limit: 100 }), { signal });
    if (!Array.isArray(rows)) throw new Error("Unexpected API response.");
    if (skip + rows.length > 5000) throw new Error("More than 5,000 records. Server-side reporting is required.");
    for (const row of rows) {
      const id = getRecordId(row);
      if (!id) throw new Error("The API returned a record with no ID.");
      result.set(id, row);
    }
    if (rows.length < 100) return [...result.values()];
  }
  throw new Error("Could not retrieve every record.");
}
function csvCell(value) {
  let text = String(value ?? "");
  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function csvExport(name, rows) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name + "-" + dateSuffix() + ".csv"; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Tile({ label, value, tone = "text" }) {
  return <div style={PANEL}><span style={MUTED}>{label}</span><strong style={{ display: "block", marginTop: 8, fontSize: 26, color: "var(--" + tone + ")" }}>{value}</strong></div>;
}
function Filter({ title, value, options, onChange }) {
  return <label style={{ ...MUTED, display: "grid", gap: 5, flex: "1 1 120px", minWidth: 0 }}>{title}<select className="filter-select" style={{ width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
}
function Field({ label, children, wide = false }) {
  return <label className={"form-field" + (wide ? " full-width" : "")}><span>{label}</span>{children}</label>;
}
function Btn({ children, onClick, primary = false, disabled = false }) {
  return <button type="button" className={"btn btn-" + (primary ? "primary" : "secondary") + " btn-sm"} onClick={onClick} disabled={disabled}>{children}</button>;
}
function useDirectory(kind, enabled) {
  const [snapshot, setSnapshot] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController(), signal = controller.signal;
    const jobs = { rows: readAll(CONFIG[kind].path, signal), employees: readAll("/employees/", signal) };
    if (kind === "designation") jobs.departments = readAll("/departments/", signal);
    if (kind === "department") jobs.designations = readAll("/designations/", signal);
    Promise.allSettled(Object.values(jobs)).then((responses) => {
      if (signal.aborted) return;
      const data = { ...EMPTY }, errors = {};
      Object.keys(jobs).forEach((key, index) => {
        const res = responses[index];
        if (res.status === "fulfilled") data[key] = res.value;
        else errors[key] = res.reason?.message || "Unable to load records.";
      });
      setSnapshot({ version, kind, data, errors });
    });
    return () => controller.abort();
  }, [kind, version, enabled]);
  const loading = snapshot?.version !== version || snapshot?.kind !== kind;
  return { loading, data: loading ? EMPTY : snapshot.data, errors: loading ? {} : snapshot.errors, refresh: () => setVersion((prev) => prev + 1) };
}
function OrganizationSettings({ onNotify }) {
  const [snapshot, setSnapshot] = useState(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState({ name: "", timezone: "", currency: "", working_days: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const lock = useRef(false);
  const formFrom = (row) => ({ name: row.name, timezone: row.timezone, currency: row.currency, working_days: row.working_days || [] });
  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/organization-settings/", { signal: controller.signal }).then((row) => {
      if (controller.signal.aborted) return;
      setSnapshot({ version, row }); setForm({ name: row.name, timezone: row.timezone, currency: row.currency, working_days: row.working_days || [] }); setError(""); setConfirmed(false);
    }).catch((err) => {
      if (controller.signal.aborted) return;
      setSnapshot({ version, row: null }); setError(err.status === 404 ? "Settings route unavailable or organization inactive. Check the new backend route and restart FastAPI." : err.message || "Unable to load settings.");
    });
    return () => controller.abort();
  }, [version]);
  const loading = snapshot?.version !== version;
  const original = snapshot?.row;
  const scheduleChanged = original && (form.timezone !== original.timezone || form.currency !== original.currency || [...form.working_days].sort().join(",") !== [...(original.working_days || [])].sort().join(","));
  const changed = original && (scheduleChanged || form.name !== original.name);
  const change = (key, value) => { setForm((prev) => ({ ...prev, [key]: value })); setConfirmed(false); };
  async function save(event) {
    event.preventDefault();
    if (!changed || lock.current) return;
    setError("");
    let payload;
    try {
      payload = settingsPayload(form);
      if (scheduleChanged && !confirmed) throw new Error("Confirm the changes to work schedule, timezone or currency.");
    } catch (err) { setError(err.message); return; }
    lock.current = true; setBusy(true);
    try {
      const result = await apiRequest("/organization-settings/", { method: "PUT", body: payload });
      setSnapshot({ version, row: result }); setForm(formFrom(result)); setConfirmed(false);
      onNotify?.("Organization settings updated.", "success");
    } catch (err) { setError(err.message || "Unable to save settings."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="panel-card" style={{ minWidth: 0 }}>
    <div className="toolbar"><div><h2 style={{ margin: 0 }}>Organization settings</h2><p style={MUTED}>Company profile and working week</p></div><Btn disabled={busy || loading} onClick={() => { if (!changed || window.confirm("Discard unsaved settings and reload?")) setVersion((n) => n + 1); }}>Refresh</Btn></div>
    <ErrorMessage message={loading ? "" : error} />
    {loading ? <p role="status">Loading organization settings…</p> : original && <>
      <div style={{ ...GRID, marginBottom: 16 }}><Tile label="Working days / week" value={original.working_days?.length || "Not set"} tone="blue"/><Tile label="Currency" value={original.currency}/><div style={PANEL}><span style={MUTED}>Organization status</span><div style={{ marginTop: 10 }}><StatusBadge status={original.status}/></div></div></div>
      <form className="form-grid" onSubmit={save}><fieldset disabled={busy} style={{ gridColumn: "1 / -1", border: 0, margin: 0, padding: 0, minWidth: 0 }}><div className="form-grid">
        <Field label="Organization name *"><input required minLength={2} maxLength={100} value={form.name} onChange={(e) => change("name", e.target.value)}/></Field>
        <Field label="Login slug (read-only)"><input readOnly value={original.slug || ""}/></Field>
        <Field label="Timezone *"><input required maxLength={100} value={form.timezone} onChange={(e) => change("timezone", e.target.value)} placeholder="Asia/Kolkata"/></Field>
        <Field label="Currency *"><input required pattern="[A-Za-z]{3}" maxLength={3} value={form.currency} onChange={(e) => change("currency", e.target.value.toUpperCase())}/></Field>
        <div className="full-width" style={PANEL}><h3 style={{ marginTop: 0 }}>Working week</h3><div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {WEEKDAYS.map((day) => <button key={day} type="button" aria-pressed={form.working_days.includes(day)} className={"btn btn-" + (form.working_days.includes(day) ? "primary" : "secondary")} onClick={() => change("working_days", form.working_days.includes(day) ? form.working_days.filter((item) => item !== day) : [...form.working_days, day])}>{capitalize(day).slice(0, 3)}</button>)}
        </div><p style={MUTED}>{form.working_days.length} selected · {7 - form.working_days.length} weekly days off</p></div>
        <p className="full-width" style={MUTED}>Working-day changes affect future payroll calculations (including recalculations of draft runs). Currency changes do not convert existing employee salary structures or payroll results. Review working schedules and salary settings before changing these values.</p>
        {scheduleChanged && <label className="full-width"><input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}/> I have reviewed the effect of these settings on existing schedules and future calculations.</label>}
        <div className="full-width table-actions"><Btn disabled={busy || !changed} onClick={() => { setForm(formFrom(original)); setConfirmed(false); setError(""); }}>Reset</Btn><button className="btn btn-primary" type="submit" disabled={busy || !changed}>{busy ? "Saving…" : "Save settings"}</button></div>
      </div></fieldset></form>
    </>}
  </section>;
}

export default function OrganizationDirectory({ kind, onNotify }) {
  const cfg = CONFIG[kind];
  const [user] = useState(readUser);
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const canManage = roles.includes("org_admin");
  const canRead = canManage || roles.some((role) => ["manager", "hr_manager"].includes(role));
  const scoped = roles.includes("employee");
  const [tab, setTab] = useState("directory");
  const { loading, data, errors, refresh } = useDirectory(kind, canRead && tab === "directory");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [sort, setSort] = useState("name");
  const [view, setView] = useState("cards");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [memberPage, setMemberPage] = useState(1);
  const lock = useRef(false);
  const employeeCounts = countsFor(data.employees, cfg.ref);
  const counts = (row) => employeeCounts.get(getRecordId(row)) || { total: 0, active: 0 };
  const departmentMap = new Map(data.departments.map((row) => [getRecordId(row), row]));
  const departmentLabel = (id) => !id ? "Unassigned" : departmentMap.get(id)?.department_name || id;
  const linkedDesignations = (id) => data.designations.filter((row) => row.department_id === id);
  function filter(setter, value) { setter(value); setPage(1); }
  function clear() { setSearch(""); setStatus("all"); setGroupFilter("all"); setSort("name"); setPage(1); }
  function close() { if (!lock.current) { setDialog(null); setError(""); } }
  function open(type, row = null) {
    setError(""); setConfirmed(false); setMemberPage(1);
    setForm(Object.fromEntries(cfg.fields.map(([key]) => [key, row?.[key] ?? ""])));
    setDialog({ type, row });
  }
  const q = search.trim().toLowerCase();
  const groups = kind === "designation" ? [...new Set(data.rows.map((row) => row.department_id || ""))].map((id) => [id, departmentLabel(id)]) : [...new Set(data.rows.map((row) => row.city || ""))].map((city) => [city, city || "No city"]);
  const filtered = data.rows.filter((row) => (status === "all" || row.status === status) && (kind === "department" || groupFilter === "all" || groupFilter === (kind === "designation" ? row.department_id || "" : row.city || "")) &&
    [row.public_code, ...cfg.fields.map(([key]) => row[key]), kind === "designation" ? departmentLabel(row.department_id) : ""].some((value) => String(value || "").toLowerCase().includes(q)));
  if (sort === "name") filtered.sort((a, b) => String(a[cfg.key]).localeCompare(String(b[cfg.key])));
  if (sort === "headcount") filtered.sort((a, b) => counts(b).active - counts(a).active);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const availableEmployees = !errors.employees && !loading;
  const knownId = new Set(data.rows.map(getRecordId));
  const unassigned = data.employees.filter((row) => row.status === "active" && !knownId.has(row[cfg.ref])).length;
  const totalAssigned = data.employees.filter((row) => row.status === "active" && knownId.has(row[cfg.ref])).length;
  const matches = dialog?.row ? data.employees.filter((row) => row[cfg.ref] === getRecordId(dialog.row)) : [];
  const currentMemberPage = Math.min(memberPage, Math.max(1, Math.ceil(matches.length / PAGE_SIZE)));
  const deptCanEdit = kind !== "designation" || !errors.departments;
  async function submit(event) {
    event.preventDefault();
    if (!dialog || !canManage || lock.current) return;
    setError("");
    const id = getRecordId(dialog.row);
    let payload, path, method, message;
    try {
      if (dialog.type === "status") {
        if (!confirmed) throw new Error("Confirm the status change.");
        path = cfg.path + id + "/status"; method = "PATCH"; payload = { status: dialog.row.status === "active" ? "inactive" : "active" }; message = capitalize(cfg.unit) + " status updated.";
      } else {
        payload = formPayload(kind, form, dialog.row, data.departments);
        if (data.rows.some((row) => getRecordId(row) !== id && String(row[cfg.key]).trim().toLowerCase() === payload[cfg.key].toLowerCase())) throw new Error("This name already exists.");
        path = cfg.path + (id || ""); method = id ? "PUT" : "POST"; message = capitalize(cfg.unit) + (id ? " updated." : " created.");
      }
    } catch (err) { setError(err.message); return; }
    lock.current = true; setBusy(true);
    try { await apiRequest(path, { method, body: payload }); setDialog(null); refresh(); onNotify?.(message, "success"); }
    catch (err) { setError(err.message || "Unable to save record."); }
    finally { lock.current = false; setBusy(false); }
  }
  function actions(row, includeDetails = true) {
    return <div className="table-actions">
      {includeDetails && <Btn disabled={busy} onClick={() => open("details", row)}>Details</Btn>}
      {canManage && <><Btn disabled={busy || !deptCanEdit} onClick={() => open("edit", row)}>Edit</Btn><Btn disabled={busy} onClick={() => open("status", row)}>{row.status === "active" ? "Deactivate" : "Activate"}</Btn></>}
    </div>;
  }
  const columns = [
    { key: cfg.key, label: capitalize(cfg.unit), render: (row) => <strong style={WRAP}>{row[cfg.key]} {row.public_code}</strong> },
    ...(kind === "designation" ? [{ key: "department", label: "Department", render: (row) => departmentLabel(row.department_id) }] : kind === "branch" ? [{ key: "location", label: "Location", render: locationLabel }] : [{ key: "description", label: "Description", render: (row) => <span style={WRAP}>{row.description || "—"}</span> }]),
    { key: "employees", label: scoped ? "Visible active employees" : "Active employees", render: (row) => availableEmployees ? counts(row).active : "—" },
    ...(kind === "department" ? [{ key: "designations", label: "Designations", render: (row) => errors.designations ? "—" : linkedDesignations(getRecordId(row)).length }] : []),
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
    { key: "actions", label: "Actions", render: (row) => actions(row) },
  ];
  function exportRows() {
    csvExport(cfg.title.toLowerCase(), [["Code", capitalize(cfg.unit), ...cfg.fields.filter(([key]) => key !== cfg.key).map(([, label]) => label), "Status", scoped ? "Visible active employees" : "Active employees"], ...filtered.map((row) => [row.public_code, row[cfg.key], ...cfg.fields.filter(([key]) => key !== cfg.key).map(([key]) => key === "department_id" ? departmentLabel(row[key]) : row[key]), row.status, availableEmployees ? counts(row).active : ""])]);
  }
  if (!canRead) return <div className="page-section"><h1>{cfg.title}</h1><div className="panel-card">Your current role does not have access to this directory.</div></div>;
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>{cfg.title}</h1><p className="page-subtitle">{cfg.description}</p></div><div className="page-actions">{tab === "directory" && <><Btn disabled={busy || loading} onClick={refresh}>Refresh</Btn>{canManage && <Btn primary disabled={busy || loading || Boolean(errors.rows) || !deptCanEdit} onClick={() => open("edit")}>+ Add {cfg.unit}</Btn>}</>}</div></header>
    {kind === "department" && canManage && <div className="tabs-bar">{[["directory", "Departments"], ["settings", "Organization settings"]].map(([key, label]) => <button type="button" key={key} disabled={busy || Boolean(dialog)} aria-pressed={tab === key} className={"tab-btn " + (tab === key ? "active" : "")} onClick={() => setTab(key)}>{label}</button>)}</div>}
    {tab === "settings" ? <OrganizationSettings onNotify={onNotify}/> : <>
      <div style={GRID}>
        <Tile label={"Total " + cfg.title.toLowerCase()} value={loading || errors.rows ? "—" : data.rows.length} tone="blue"/>
        <Tile label="Active" value={loading || errors.rows ? "—" : data.rows.filter((row) => row.status === "active").length} tone="green"/>
        <Tile label="Inactive" value={loading || errors.rows ? "—" : data.rows.filter((row) => row.status === "inactive").length} tone="amber"/>
        <Tile label={scoped ? "Visible active staff assigned" : "Active staff assigned"} value={availableEmployees && !errors.rows ? totalAssigned : "—"}/>
      </div>
      <section className="panel-card" style={{ minWidth: 0 }}>
        <ErrorMessage message={errors.rows} onRetry={refresh}/>
        {errors.employees && <p style={{ color: "var(--amber)" }}>Employee allocation: {errors.employees}</p>}
        {errors.departments && <p style={{ color: "var(--amber)" }}>Department lookup: {errors.departments}</p>}
        {errors.designations && <p style={{ color: "var(--amber)" }}>Designation lookup: {errors.designations}</p>}
        {scoped && <p style={MUTED}>Employee figures reflect only the employee records returned to this account.</p>}
        {!errors.rows && <>
          {availableEmployees && unassigned > 0 && <p style={MUTED}>{unassigned} {scoped ? "visible " : ""}active employee(s) have no matching {cfg.unit} assignment. Review their records in Employees.</p>}
          <div className="toolbar" style={{ alignItems: "end", gap: 10, marginBottom: 14 }}>
            <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder={"Search " + cfg.title.toLowerCase()}/>
            <Filter title="Status" value={status} options={[["all", "All statuses"], ["active", "Active"], ["inactive", "Inactive"]]} onChange={(v) => filter(setStatus, v)}/>
            {kind !== "department" && <Filter title={kind === "designation" ? "Department" : "City"} value={groupFilter} options={[["all", "All"], ...groups]} onChange={(v) => filter(setGroupFilter, v)}/>}
            <Filter title="Sort" value={sort} options={[["name", "Name A–Z"], ["newest", "Newest"], ...(availableEmployees ? [["headcount", "Most active employees"]] : [])]} onChange={(v) => filter(setSort, v)}/>
            <Btn onClick={clear}>Clear filters</Btn>
          </div>
          <div className="toolbar" style={{ marginBottom: 14 }}><div className="tabs-bar">{[["cards", "Cards"], ["list", "Table"]].map(([key, label]) => <button type="button" key={key} className={"tab-btn " + (view === key ? "active" : "")} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div><Btn disabled={loading || !filtered.length} onClick={exportRows}>Export CSV</Btn></div>
          {view === "list" || loading || !visible.length ? <DataTable columns={columns} rows={visible} loading={loading} emptyTitle={"No matching " + cfg.title.toLowerCase()} emptyDescription="Clear filters or create a record."/> :
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 255px), 1fr))", gap: 12 }}>{visible.map((row) => <article key={getRecordId(row)} style={{ ...PANEL, display: "grid", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "start", justifyContent: "space-between", gap: 8 }}><div style={{ ...WRAP }}><span style={{ ...MUTED, textTransform: "capitalize" }}>{cfg.unit}</span><h3 style={{ margin: "4px 0" }}>{row[cfg.key]} {row.public_code}</h3></div><StatusBadge status={row.status}/></div>
              {kind === "designation" && <span style={{ ...MUTED, ...WRAP }}>Department: {departmentLabel(row.department_id)}</span>}
              {kind === "branch" && <span style={{ ...MUTED, ...WRAP }}>{locationLabel(row)}</span>}
              {(row.description || row.address) && <p style={{ ...MUTED, ...WRAP, margin: 0, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>{row.description || row.address}</p>}
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}><div><strong style={{ color: "var(--accent-text)", fontSize: 24 }}>{availableEmployees ? counts(row).active : "—"}</strong><div style={MUTED}>{scoped ? "Visible active staff" : "Active staff"}</div></div>{kind === "department" && <div><strong style={{ fontSize: 24 }}>{errors.designations ? "—" : linkedDesignations(getRecordId(row)).length}</strong><div style={MUTED}>Designations</div></div>}</div>
              {actions(row)}
            </article>)}</div>}
          <Pagination page={currentPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/>
        </>}
      </section>
    </>}
    {dialog && <Modal isOpen title={dialog.type === "details" ? capitalize(cfg.unit) + " details" : dialog.type === "status" ? "Change status" : (dialog.row ? "Edit " : "Add ") + cfg.unit} size={dialog.type === "details" || kind === "branch" ? "lg" : "md"} onClose={close}
      footer={<><Btn disabled={busy} onClick={close}>{dialog.type === "details" ? "Close" : "Cancel"}</Btn>{dialog.type !== "details" && <button type="submit" form="directory-form" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>}</>}>
      <ErrorMessage message={error}/>
      {dialog.type === "details" ? <div style={{ display: "grid", gap: 14 }}>
        <section style={PANEL}><StatusBadge status={dialog.row.status}/><h3 style={WRAP}>{dialog.row[cfg.key]} {dialog.row.public_code}</h3><div style={GRID}>{cfg.fields.filter(([key]) => key !== cfg.key).map(([key, label]) => <div key={key} style={WRAP}><span style={MUTED}>{label}</span><p style={{ whiteSpace: "pre-wrap" }}>{key === "department_id" ? departmentLabel(dialog.row[key]) : dialog.row[key] || "—"}</p></div>)}</div></section>
        <div style={GRID}><Tile label={scoped ? "Visible staff records" : "Staff records"} value={availableEmployees ? counts(dialog.row).total : "—"}/><Tile label="Active staff" value={availableEmployees ? counts(dialog.row).active : "—"} tone="green"/></div>
        {kind === "department" && <section style={PANEL}><h3>Linked designations</h3>{errors.designations ? <p style={MUTED}>Designation data unavailable.</p> : linkedDesignations(getRecordId(dialog.row)).length ? <div style={{ display: "grid", gap: 6, maxHeight: 180, overflowY: "auto" }}>{linkedDesignations(getRecordId(dialog.row)).map((row) => <div key={getRecordId(row)} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span style={WRAP}>{row.designation_name}</span><StatusBadge status={row.status}/></div>)}</div> : <p style={MUTED}>No linked designations.</p>}</section>}
        <h3>Assigned employees</h3>{availableEmployees ? <><DataTable rows={matches.slice((currentMemberPage - 1) * PAGE_SIZE, currentMemberPage * PAGE_SIZE)} columns={[{ key: "employee_code", label: "Code" }, { key: "name", label: "Employee", render: employeeName }, { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> }]} emptyTitle="No assigned employees"/><Pagination page={currentMemberPage} pageSize={PAGE_SIZE} total={matches.length} onPageChange={setMemberPage}/></> : <p style={MUTED}>Employee data unavailable.</p>}
        {actions(dialog.row, false)}
      </div> : <form id="directory-form" className="form-grid" onSubmit={submit}><fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, gridColumn: "1 / -1" }}><div className="form-grid">
        {dialog.type === "edit" ? cfg.fields.map(([key, label, max, type]) => <Field key={key} label={label + (key === cfg.key ? " *" : "")} wide={key === cfg.key || type === "textarea"}>
          {type === "department" ? <select value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Unassigned</option>{form[key] && !data.departments.some((row) => getRecordId(row) === form[key] && row.status === "active") && <option value={form[key]}>{departmentLabel(form[key])} (existing inactive / unavailable)</option>}{data.departments.filter((row) => row.status === "active").map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{row.department_name}</option>)}</select> : type === "textarea" ? <textarea rows={3} maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/> : <input required={key === cfg.key} minLength={key === cfg.key ? 2 : undefined} maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/>}
        </Field>) : <>
          <div className="full-width" style={PANEL}><strong>{dialog.row[cfg.key]}</strong><p><StatusBadge status={dialog.row.status}/> → <StatusBadge status={dialog.row.status === "active" ? "inactive" : "active"}/></p>
            {dialog.row.status === "active" && <p style={{ color: "var(--amber)" }}>{availableEmployees ? counts(dialog.row).active + (scoped ? " visible" : "") + " active employee(s) are assigned." : "Employee assignment counts are unavailable."} {kind === "department" && !errors.designations ? linkedDesignations(getRecordId(dialog.row)).filter((row) => row.status === "active").length + " active designation(s) are linked. " : ""}Deactivation does not move or remove existing assignments.</p>}
            {dialog.row.status !== "active" && kind === "designation" && dialog.row.department_id && departmentMap.get(dialog.row.department_id)?.status !== "active" && <p style={{ color: "var(--amber)" }}>The linked department is inactive or unavailable. Review it before activation.</p>}
          </div><label className="full-width"><input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}/> Confirm status change</label>
        </>}
      </div></fieldset></form>}
    </Modal>}
  </div>;
}

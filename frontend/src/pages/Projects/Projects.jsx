import { useEffect, useRef, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import SearchBar from "../../components/common/SearchBar";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { apiRequest, buildQueryString } from "../../services/api";
import { getRecordId } from "../../utils/formatters";

const PAGE_SIZE = 10;
const EMPTY = { projects: [], tasks: [], employees: [] };
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12 };
const PANEL = { padding: 16, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface-alt)", minWidth: 0 };
const MUTED = { fontSize: 12, color: "var(--text-muted)" };
const WRAP = { overflowWrap: "anywhere", minWidth: 0 };
function readUser() {
  try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); } catch { return null; }
}
function today() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
function day(value) { return value ? String(value).slice(0, 10) : ""; }
function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(day(value) + "T00:00:00Z");
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : String(value);
}
function label(value) { return String(value || "unknown").replaceAll("_", " "); }
function employeeName(row, id = "") { return [row?.full_name, row?.employee_code].filter(Boolean).join(" · ") || id || "Unknown employee"; }
function teamIds(project) { return [...new Set([project?.owner_id, ...(project?.member_ids || [])].filter(Boolean))]; }
function isOpen(row) { return ["todo", "in_progress"].includes(row.status); }
function overdue(row, now = today()) { return isOpen(row) && Boolean(day(row.due_date)) && day(row.due_date) < now; }
async function readAll(path, signal) {
  const rows = new Map();
  for (let skip = 0; skip <= 5000; skip += 100) {
    const page = await apiRequest(path + buildQueryString({ skip, limit: 100 }), { signal });
    if (!Array.isArray(page)) throw new Error("Unexpected response from server.");
    if (skip + page.length > 5000) throw new Error("More than 5,000 records. Server-side reporting is required.");
    for (const row of page) {
      const id = getRecordId(row);
      if (!id) throw new Error("A record returned by the API has no ID.");
      rows.set(id, row);
    }
    if (page.length < 100) return [...rows.values()];
  }
  throw new Error("Unable to retrieve the complete list.");
}
function useWorkspace(enabled) {
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.allSettled(["/projects/", "/tasks/", "/employees/"].map((path) => readAll(path, signal))).then((responses) => {
      if (signal.aborted) return;
      const data = { ...EMPTY }, errors = {};
      ["projects", "tasks", "employees"].forEach((key, i) => {
        if (responses[i].status === "fulfilled") data[key] = responses[i].value;
        else errors[key] = responses[i].reason?.message || "Unable to load records.";
      });
      setSnapshot({ version, data, errors });
    });
    return () => controller.abort();
  }, [version, enabled]);
  const loading = snapshot?.version !== version;
  return { loading, data: loading ? EMPTY : snapshot.data, errors: loading ? {} : snapshot.errors, refresh: () => setVersion((n) => n + 1) };
}
function Tile({ label, value, tone = "text" }) {
  return <div style={PANEL}><span style={MUTED}>{label}</span><strong style={{ display: "block", fontSize: 26, marginTop: 8, color: "var(--" + tone + ")" }}>{value}</strong></div>;
}
function Field({ label, children, wide = false }) {
  return <label className={"form-field" + (wide ? " full-width" : "")}><span>{label}</span>{children}</label>;
}
function Filter({ title, value, options, onChange }) {
  return <label style={{ ...MUTED, display: "grid", gap: 4, flex: "1 1 120px", minWidth: 0 }}>{title}
    <select className="filter-select" style={{ width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
  </label>;
}
function csvCell(value) {
  let str = String(value ?? "");
  if (/^\s*[=+\-@]/.test(str) || /^[\t\r\n]/.test(str)) str = "'" + str;
  return '"' + str.replaceAll('"', '""') + '"';
}
function exportCsv(filename, rows) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PROJECT_STATES = ["planned", "active", "completed", "archived"];
function nextProjectStatuses(status) {
  return ({ planned: ["active", "archived"], active: ["completed", "archived"] })[status] || [];
}
function progressFor(tasks) {
  const relevant = tasks.filter((task) => task.status !== "cancelled");
  const done = relevant.filter((task) => task.status === "completed").length;
  return { total: tasks.length, relevant: relevant.length, done, open: tasks.filter(isOpen).length, overdue: tasks.filter((task) => overdue(task)).length, percent: relevant.length ? Math.round(done / relevant.length * 100) : null };
}
function projectPayload(form) {
  const name = form.name.trim();
  if (name.length < 2 || name.length > 150 || !form.owner_id) throw new Error("Enter a project name and choose an active owner.");
  if (form.start_date && form.due_date && form.due_date < form.start_date) throw new Error("Due date cannot be before the start date.");
  return { name, description: form.description.trim() || null, owner_id: form.owner_id, member_ids: [...new Set(form.member_ids)].filter((id) => id !== form.owner_id), start_date: form.start_date || null, due_date: form.due_date || null };
}
function Progress({ stats, scoped, available }) {
  if (!available) return <span style={MUTED}>Task progress unavailable</span>;
  if (!stats.relevant) return <span style={MUTED}>{scoped ? "No visible non-cancelled tasks" : "No non-cancelled tasks"}</span>;
  return <div style={{ display: "grid", gap: 6 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}><span>{stats.done}/{stats.relevant} {scoped ? "visible " : ""}tasks completed</span><strong>{stats.percent}%</strong></div>
    <div role="progressbar" aria-label={scoped ? "Visible task completion" : "Project task completion"} aria-valuenow={stats.percent} aria-valuemin={0} aria-valuemax={100} style={{ height: 7, borderRadius: 10, background: "var(--border)", overflow: "hidden" }}><div style={{ width: stats.percent + "%", height: "100%", background: "var(--accent)" }}/></div>
  </div>;
}
function ProjectFields({ form, setForm, employees }) {
  const [search, setSearch] = useState("");
  const change = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const active = employees.filter((row) => row.status === "active");
  const visible = active.filter((row) => getRecordId(row) !== form.owner_id && employeeName(row).toLowerCase().includes(search.trim().toLowerCase()));
  const activeIds = new Set(active.map(getRecordId));
  const inactiveSelected = form.member_ids.filter((id) => !activeIds.has(id) && id !== form.owner_id);
  return <>
    <Field label="Project name *" wide><input required minLength={2} maxLength={150} value={form.name} onChange={(e) => change("name", e.target.value)}/></Field>
    <Field label="Project owner *" wide><select required value={form.owner_id} onChange={(e) => setForm((prev) => ({ ...prev, owner_id: e.target.value, member_ids: prev.member_ids.filter((id) => id !== e.target.value) }))}><option value="">Choose active employee</option>{form.owner_id && !activeIds.has(form.owner_id) && <option value={form.owner_id}>Inactive or unavailable owner: {form.owner_id}</option>}{active.map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{employeeName(row, getRecordId(row))}</option>)}</select></Field>
    <Field label="Start date"><input type="date" value={form.start_date} onChange={(e) => change("start_date", e.target.value)}/></Field>
    <Field label="Due date"><input type="date" min={form.start_date || undefined} value={form.due_date} onChange={(e) => change("due_date", e.target.value)}/></Field>
    <Field label="Description" wide><textarea rows={3} maxLength={1000} value={form.description} onChange={(e) => change("description", e.target.value)}/></Field>
    <div className="full-width" style={PANEL}><div className="toolbar" style={{ marginBottom: 10 }}><strong>Team members ({form.member_ids.filter((id) => id !== form.owner_id).length})</strong><SearchBar value={search} onChange={setSearch} placeholder="Find employees"/></div>
      <p style={MUTED}>The project owner is automatically part of the team.</p>
      <div style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 8 }}>
        {inactiveSelected.map((id) => <label key={id} style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--amber)", ...WRAP }}><input type="checkbox" checked onChange={() => change("member_ids", form.member_ids.filter((item) => item !== id))}/> Remove unavailable member ({id})</label>)}
        {visible.map((row) => { const id = getRecordId(row); return <label key={id} style={{ display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={form.member_ids.includes(id)} onChange={(e) => setForm((prev) => ({ ...prev, member_ids: e.target.checked ? [...prev.member_ids, id] : prev.member_ids.filter((item) => item !== id) }))}/>{employeeName(row, id)}</label>; })}
        {!visible.length && <p style={MUTED}>No matching active employees.</p>}
      </div>
    </div>
  </>;
}

export default function Projects({ onNotify }) {
  const [user] = useState(readUser);
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const canManage = roles.some((role) => ["org_admin", "manager"].includes(role));
  const canRead = canManage || roles.includes("employee");
  const scoped = Boolean(user?.employee_id);
  const { data, errors, loading, refresh } = useWorkspace(canRead);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [owner, setOwner] = useState("all");
  const [deadline, setDeadline] = useState("all");
  const [view, setView] = useState("cards");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [taskPage, setTaskPage] = useState(1);
  const lock = useRef(false);
  const employeeMap = new Map(data.employees.map((row) => [getRecordId(row), row]));
  const nameOf = (id) => employeeName(employeeMap.get(id), id);
  const grouped = new Map();
  data.tasks.forEach((task) => { if (!grouped.has(task.project_id)) grouped.set(task.project_id, []); grouped.get(task.project_id).push(task); });
  const stats = (row) => progressFor(grouped.get(getRecordId(row)) || []);
  const isLate = (row) => ["planned", "active"].includes(row.status) && Boolean(day(row.due_date)) && day(row.due_date) < today();
  function filter(setter, value) { setter(value); setPage(1); }
  function clear() { setSearch(""); setStatus("all"); setOwner("all"); setDeadline("all"); setSort("newest"); setPage(1); }
  function close() { if (!lock.current) { setDialog(null); setError(""); } }
  function open(kind, row = null, next = "") {
    setError(""); setTaskPage(1);
    if (kind === "edit") setForm({ name: row?.name || "", description: row?.description || "", owner_id: row?.owner_id || "", member_ids: (row?.member_ids || []).filter((id) => id !== row?.owner_id), start_date: day(row?.start_date), due_date: day(row?.due_date) });
    if (kind === "status") setForm({ status: next, confirmed: false });
    setDialog({ kind, row });
  }
  async function save(operation, message) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await operation(); setDialog(null); refresh(); onNotify?.(message, "success"); }
    catch (err) { setError(err.message || "Unable to save project."); }
    finally { lock.current = false; setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    if (!dialog || lock.current) return;
    const id = getRecordId(dialog.row);
    try {
      if (dialog.kind === "edit") {
        const payload = projectPayload(form);
        if ([payload.owner_id, ...payload.member_ids].some((id) => employeeMap.get(id)?.status !== "active")) throw new Error("Select only active employees for the project team.");
        return save(() => apiRequest(id ? "/projects/" + id : "/projects/", { method: id ? "PUT" : "POST", body: payload }), id ? "Project updated." : "Project created.");
      }
      if (dialog.kind === "status") {
        if (!nextProjectStatuses(dialog.row.status).includes(form.status) || !form.confirmed) throw new Error("Confirm an allowed status transition.");
        return save(() => apiRequest("/projects/" + id + "/status", { method: "PATCH", body: { status: form.status } }), "Project status updated.");
      }
    } catch (err) { setError(err.message); }
  }
  const q = search.trim().toLowerCase();
  const filtered = data.projects.filter((row) => (status === "all" || row.status === status) &&
    (owner === "all" || row.owner_id === owner) &&
    (deadline === "all" || (deadline === "late" ? isLate(row) : deadline === "none" ? !row.due_date : Boolean(row.due_date) && !isLate(row))) &&
    [row.public_code, row.name, row.description, nameOf(row.owner_id), ...teamIds(row).map(nameOf)].some((value) => String(value || "").toLowerCase().includes(q)));
  if (sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "due") filtered.sort((a, b) => (day(a.due_date) || "9999").localeCompare(day(b.due_date) || "9999"));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const button = (text, handler, primary = false, disabled = false) => <button type="button" className={"btn btn-" + (primary ? "primary" : "secondary") + " btn-sm"} disabled={busy || disabled} onClick={handler}>{text}</button>;
  const controls = (row) => <div className="table-actions">{button("Details", () => open("details", row))}
    {canManage && button("Edit", () => open("edit", row), false, Boolean(errors.employees))}
    {canManage && nextProjectStatuses(row.status).length > 0 && button("Change status", () => open("status", row, nextProjectStatuses(row.status)[0]), true)}
  </div>;
  const columns = [
    { key: "name", label: "Project", render: (row) => <strong style={WRAP}>{row.name} {row.public_code}</strong> },
    { key: "owner", label: "Owner", render: (row) => nameOf(row.owner_id) },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
    { key: "due_date", label: "Deadline", render: (row) => <span style={{ color: isLate(row) ? "var(--red)" : "var(--text)" }}>{dateLabel(row.due_date)}</span> },
    { key: "team", label: "Team size", render: (row) => teamIds(row).length },
    { key: "progress", label: "Task progress", render: (row) => <div style={{ minWidth: 120 }}><Progress stats={stats(row)} scoped={scoped} available={!errors.tasks}/></div> },
    { key: "actions", label: "Actions", render: controls },
  ];
  const detailTasks = dialog?.kind === "details" ? grouped.get(getRecordId(dialog.row)) || [] : [];
  const detailPage = Math.min(taskPage, Math.max(1, Math.ceil(detailTasks.length / PAGE_SIZE)));
  const removedAssignees = dialog?.kind === "edit" && dialog.row ? (grouped.get(getRecordId(dialog.row)) || []).filter((task) => isOpen(task) && ![form.owner_id, ...form.member_ids].includes(task.assignee_id)) : [];
  if (!canRead) return <div className="page-section"><h1>Projects</h1><div className="panel-card">Your current role does not have project access.</div></div>;
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>Project management</h1><p className="page-subtitle">Track project deadlines, teams and task completion.</p></div><div className="page-actions">
      {button("Refresh", refresh, false, loading)}
      {canManage && button("+ New project", () => open("edit"), true, loading || Boolean(errors.projects || errors.employees) || !data.employees.some((row) => row.status === "active"))}
    </div></header>
    <div style={GRID}>
      <Tile label="Projects" value={loading || errors.projects ? "—" : data.projects.length} tone="blue"/>
      <Tile label="Active" value={loading || errors.projects ? "—" : data.projects.filter((row) => row.status === "active").length} tone="green"/>
      <Tile label="Completed" value={loading || errors.projects ? "—" : data.projects.filter((row) => row.status === "completed").length}/>
      <Tile label="Overdue projects" value={loading || errors.projects ? "—" : data.projects.filter(isLate).length} tone="red"/>
    </div>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <ErrorMessage message={errors.projects} onRetry={refresh}/>
      {errors.employees && <p style={{ color: "var(--amber)" }}>Employee directory: {errors.employees}</p>}
      {errors.tasks && <p style={{ color: "var(--amber)" }}>Task progress: {errors.tasks}</p>}
      {scoped && <p style={MUTED}>Your account is linked to an employee. Progress represents only tasks returned to this account (assigned to you), not whole-project completion.</p>}
      {!errors.projects && <>
        <div className="toolbar" style={{ alignItems: "end", gap: 10, marginBottom: 14 }}>
          <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder="Search project or team"/>
          <Filter title="Status" value={status} options={[["all", "All statuses"], ...PROJECT_STATES.map((key) => [key, label(key)])]} onChange={(v) => filter(setStatus, v)}/>
          <Filter title="Owner" value={owner} options={[["all", "All owners"], ...[...new Set(data.projects.map((row) => row.owner_id))].map((id) => [id, nameOf(id)])]} onChange={(v) => filter(setOwner, v)}/>
          <Filter title="Deadline" value={deadline} options={[["all", "All deadlines"], ["late", "Overdue"], ["scheduled", "Scheduled / closed"], ["none", "No deadline"]]} onChange={(v) => filter(setDeadline, v)}/>
          <Filter title="Sort by" value={sort} options={[["newest", "Newest"], ["name", "Name"], ["due", "Earliest deadline"]]} onChange={(v) => filter(setSort, v)}/>
          {button("Clear", clear)}
        </div>
        <div className="toolbar" style={{ marginBottom: 14 }}><div className="tabs-bar">{[["cards", "Cards"], ["list", "List"]].map(([key, text]) => <button type="button" className={"tab-btn " + (view === key ? "active" : "")} key={key} aria-pressed={view === key} onClick={() => setView(key)}>{text}</button>)}</div>
          {button("Export CSV", () => exportCsv("projects-" + today() + ".csv", [["Project", "Owner", "Status", "Start", "Due", "Team size", scoped ? "Visible task completion (%)" : "Task completion (%)"], ...filtered.map((row) => [row.name, nameOf(row.owner_id), row.status, row.start_date, row.due_date, teamIds(row).length, errors.tasks ? "" : stats(row).percent])]), false, loading || !filtered.length)}
        </div>
        {view === "list" || loading || !visible.length ? <DataTable columns={columns} rows={visible} loading={loading} emptyTitle="No matching projects" emptyDescription="Try clearing the filters or create a project."/> :
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 270px), 1fr))", gap: 14 }}>
            {visible.map((row) => <article key={getRecordId(row)} style={{ ...PANEL, display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "start" }}><h3 style={{ ...WRAP, margin: 0, fontSize: 17 }}>{row.name} {row.public_code}</h3><StatusBadge status={row.status}/></div>
              {row.description && <p style={{ ...MUTED, ...WRAP, margin: 0, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{row.description}</p>}
              <div style={{ display: "grid", gap: 6, ...MUTED }}><span style={WRAP}>Owner: {nameOf(row.owner_id)}</span><span>Team: {teamIds(row).length} members</span><span style={{ color: isLate(row) ? "var(--red)" : "var(--text-muted)" }}>Due: {dateLabel(row.due_date)} {isLate(row) && "· Overdue"}</span></div>
              <Progress stats={stats(row)} available={!errors.tasks} scoped={scoped}/>
              {!errors.tasks && <span style={MUTED}>{stats(row).open} open · {stats(row).overdue} overdue {scoped ? "(visible tasks)" : "tasks"}</span>}
              {controls(row)}
            </article>)}
          </div>}
        <Pagination page={currentPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/>
      </>}
    </section>
    {dialog && <Modal isOpen size={dialog.kind === "status" ? "md" : "lg"} title={dialog.kind === "details" ? "Project details" : dialog.kind === "status" ? "Change project status" : dialog.row ? "Edit project" : "New project"} onClose={close}
      footer={<>{button(dialog.kind === "details" ? "Close" : "Cancel", close)}{dialog.kind !== "details" && <button type="submit" form="project-form" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>}</>}>
      <ErrorMessage message={error}/>
      {dialog.kind === "details" ? <div style={{ display: "grid", gap: 16 }}>
        <section style={PANEL}><StatusBadge status={dialog.row.status}/><h3 style={WRAP}>{dialog.row.name} {dialog.row.public_code}</h3><p style={{ ...WRAP, whiteSpace: "pre-wrap" }}>{dialog.row.description || "No description"}</p><p>Start: {dateLabel(dialog.row.start_date)} · Due: {dateLabel(dialog.row.due_date)}</p><Progress stats={stats(dialog.row)} available={!errors.tasks} scoped={scoped}/></section>
        <section style={PANEL}><h3>Project team</h3><p style={WRAP}><strong>Owner:</strong> {nameOf(dialog.row.owner_id)}</p><ul>{teamIds(dialog.row).filter((id) => id !== dialog.row.owner_id).map((id) => <li key={id} style={WRAP}>{nameOf(id)}</li>)}</ul></section>
        <h3>{scoped ? "My visible project tasks" : "Project tasks"}</h3>
        <ErrorMessage message={errors.tasks}/>
        {!errors.tasks && <><DataTable rows={detailTasks.slice((detailPage - 1) * PAGE_SIZE, detailPage * PAGE_SIZE)} columns={[
          { key: "title", label: "Task" }, { key: "assignee", label: "Assignee", render: (row) => nameOf(row.assignee_id) },
          { key: "due", label: "Due", render: (row) => dateLabel(row.due_date) },
          { key: "priority", label: "Priority", render: (row) => <StatusBadge status={row.priority}/> },
          { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
        ]} emptyTitle="No visible tasks"/><Pagination page={detailPage} pageSize={PAGE_SIZE} total={detailTasks.length} onPageChange={setTaskPage}/></>}
        {canManage && controls(dialog.row)}
      </div> : <form id="project-form" onSubmit={submit} className="form-grid"><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, gridColumn: "1 / -1" }}><div className="form-grid">
        {dialog.kind === "edit" ? <>
          <ProjectFields form={form} setForm={setForm} employees={data.employees}/>
          {removedAssignees.length > 0 && <p className="full-width" style={{ color: "var(--amber)" }}>Warning: {removedAssignees.length} visible open task(s) are assigned to removed team members. Reassign tasks before removing members.</p>}
        </> : <>
          <div className="full-width" style={PANEL}><h3>{dialog.row.name} {dialog.row.public_code}</h3><StatusBadge status={dialog.row.status}/></div>
          <Field label="New status" wide><select value={form.status} onChange={(e) => setForm({ status: e.target.value, confirmed: false })}>{nextProjectStatuses(dialog.row.status).map((key) => <option key={key} value={key}>{label(key)}</option>)}</select></Field>
          {["completed", "archived"].includes(form.status) && <p className="full-width" style={{ color: "var(--amber)" }}>This status is final. {errors.tasks ? "Task counts unavailable." : stats(dialog.row).open + (scoped ? " visible" : "") + " open task(s) remain."} Resolve open work first; creating or editing tasks in closed projects is blocked by the backend.</p>}
          <label className="full-width"><input type="checkbox" required checked={form.confirmed} onChange={(e) => setForm({ ...form, confirmed: e.target.checked })}/> Confirm status change</label>
        </>}
      </div></fieldset></form>}
    </Modal>}
  </div>;
}

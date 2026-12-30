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
const TASK_STATES = ["todo", "in_progress", "completed", "cancelled"];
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

const PRIORITIES = ["low", "medium", "high", "urgent"];
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const TONES = { todo: "text-muted", in_progress: "blue", completed: "green", cancelled: "red" };
function nextTaskStatuses(status) {
  return ({ todo: ["in_progress", "cancelled"], in_progress: ["completed", "cancelled", "todo"] })[status] || [];
}
function openProject(project) { return project && ["planned", "active"].includes(project.status); }
function assignmentOptions(project, employees) {
  const ids = new Set(teamIds(project));
  return employees.filter((row) => row.status === "active" && ids.has(getRecordId(row)));
}
function taskPayload(form, edit, projects, employees) {
  const title = form.title.trim();
  if (title.length < 2 || title.length > 150 || !form.project_id || !form.assignee_id || !form.due_date || !PRIORITIES.includes(form.priority)) throw new Error("Enter a title, project, assignee, due date and priority.");
  const project = projects.find((row) => getRecordId(row) === form.project_id);
  if (!openProject(project)) throw new Error("Choose a planned or active project.");
  if (!assignmentOptions(project, employees).some((row) => getRecordId(row) === form.assignee_id)) throw new Error("The assignee must be an active member or owner of the selected project.");
  const payload = { title, description: form.description.trim() || null, assignee_id: form.assignee_id, due_date: form.due_date, priority: form.priority };
  if (!edit) payload.project_id = form.project_id;
  return payload;
}
function dueText(row) {
  if (overdue(row)) return "Overdue · " + dateLabel(row.due_date);
  if (isOpen(row) && day(row.due_date) === today()) return "Due today";
  return dateLabel(row.due_date);
}
function History({ history }) {
  const sorted = [...(history || [])].sort((a, b) => String(b.changed_at || "").localeCompare(String(a.changed_at || "")));
  return <section style={PANEL}><h3>Status history</h3>{!sorted.length ? <p style={MUTED}>No history recorded.</p> : <div style={{ display: "grid", gap: 10, maxHeight: 280, overflowY: "auto" }}>
    {sorted.map((entry, index) => { const time = new Date(entry.changed_at); return <div key={index} style={{ display: "flex", alignItems: "start", gap: 12, borderBottom: "1px solid var(--border)", paddingBottom: 8 }}><StatusBadge status={entry.status}/><div style={WRAP}><div>{entry.changed_at && Number.isFinite(time.getTime()) ? time.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—"}</div><span style={MUTED}>{entry.changed_by ? "User ID: " + entry.changed_by : ""}</span></div></div>; })}
  </div>}</section>;
}
function TaskFields({ form, setForm, projects, employees, isEdit }) {
  const project = projects.find((row) => getRecordId(row) === form.project_id);
  const candidates = assignmentOptions(project, employees);
  const change = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  return <>
    <Field label="Task title *" wide><input value={form.title} required minLength={2} maxLength={150} onChange={(e) => change("title", e.target.value)}/></Field>
    <Field label="Project *"><select required disabled={isEdit} value={form.project_id} onChange={(e) => setForm((prev) => ({ ...prev, project_id: e.target.value, assignee_id: "" }))}><option value="">Choose a project</option>{projects.filter((row) => openProject(row) || getRecordId(row) === form.project_id).map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{row.name}</option>)}</select></Field>
    <Field label="Assignee *"><select required disabled={!project} value={form.assignee_id} onChange={(e) => change("assignee_id", e.target.value)}><option value="">Choose team member</option>{form.assignee_id && !candidates.some((row) => getRecordId(row) === form.assignee_id) && <option value={form.assignee_id}>Unavailable assignee ({form.assignee_id})</option>}{candidates.map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{employeeName(row, getRecordId(row))}</option>)}</select></Field>
    {project && !candidates.length && <p className="full-width" style={{ color: "var(--amber)" }}>This project has no eligible active team members. Update its team in Projects first.</p>}
    <Field label="Priority"><select value={form.priority} onChange={(e) => change("priority", e.target.value)}>{PRIORITIES.map((key) => <option key={key} value={key}>{label(key)}</option>)}</select></Field>
    <Field label="Due date *"><input required type="date" value={form.due_date} onChange={(e) => change("due_date", e.target.value)}/></Field>
    {project?.due_date && form.due_date > day(project.due_date) && <p className="full-width" style={{ color: "var(--amber)" }}>Task deadline is later than the project deadline ({dateLabel(project.due_date)}).</p>}
    <Field label="Description" wide><textarea rows={4} maxLength={2000} value={form.description} onChange={(e) => change("description", e.target.value)}/></Field>
  </>;
}
function Board({ rows, projectName, nameOf, canManage, busy, onDetails, onEdit, onStatus, canEdit, canMove }) {
  const [dragged, setDragged] = useState("");
  const [over, setOver] = useState("");
  const [limits, setLimits] = useState({});
  const dragging = rows.find((row) => getRecordId(row) === dragged);
  const validDrop = (status) => Boolean(dragging && canMove(dragging) && nextTaskStatuses(dragging.status).includes(status) && !busy);
  function drop(event, status) {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    const row = rows.find((item) => getRecordId(item) === id && id === dragged);
    setDragged(""); setOver("");
    if (row && canMove(row) && nextTaskStatuses(row.status).includes(status) && !busy) onStatus(row, status);
  }
  return <div style={{ overflowX: "auto", paddingBottom: 8 }}><div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(245px, 1fr))", gap: 12, minWidth: 1016 }}>
    {TASK_STATES.map((status) => {
      const tasks = rows.filter((row) => row.status === status), limit = limits[status] || 20;
      return <section key={status} aria-label={label(status) + " column"} style={{ ...PANEL, padding: 12, borderColor: over === status && validDrop(status) ? "var(--accent)" : "var(--border)", outline: over === status && validDrop(status) ? "2px solid var(--accent)" : "none", minHeight: 210 }}
        onDragOver={(event) => { if (validDrop(status)) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setOver(status); } }}
        onDrop={(event) => drop(event, status)} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(""); }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingBottom: 12 }}><strong style={{ color: "var(--" + TONES[status] + ")", textTransform: "capitalize" }}>{label(status)}</strong><span style={{ ...MUTED, background: "var(--surface)", border: "1px solid var(--border)", padding: "2px 8px", borderRadius: 20 }}>{tasks.length}</span></div>
        <div style={{ display: "grid", gap: 10 }}>
          {!tasks.length && <p style={{ ...MUTED, textAlign: "center", padding: 12 }}>No tasks</p>}
          {tasks.slice(0, limit).map((row) => <article key={getRecordId(row)} draggable={canMove(row) && nextTaskStatuses(row.status).length > 0 && !busy}
            onDragStart={(event) => { if (!canMove(row) || busy) { event.preventDefault(); return; } event.dataTransfer.setData("text/plain", getRecordId(row)); event.dataTransfer.effectAllowed = "move"; setDragged(getRecordId(row)); }}
            onDragEnd={() => { setDragged(""); setOver(""); }} style={{ display: "grid", gap: 10, border: "1px solid var(--border)", background: "var(--surface)", borderRadius: 10, padding: 12, opacity: dragged === getRecordId(row) ? 0.55 : 1, ...WRAP }}>
              <div><span style={MUTED}>{projectName(row.project_id)}</span><h4 style={{ margin: "5px 0", ...WRAP }}>{row.title} {row.public_code}</h4></div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}><StatusBadge status={row.priority}/>{overdue(row) && <span style={{ fontSize: 11, color: "var(--red)" }}>Overdue</span>}</div>
              <div style={{ ...MUTED, display: "grid", gap: 5 }}><span>{nameOf(row.assignee_id)}</span><span>{dueText(row)}</span></div>
              <div className="table-actions"><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onDetails(row)}>Details</button>{canManage && <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !canEdit(row)} onClick={() => onEdit(row)}>Edit</button>}</div>
              {canMove(row) && nextTaskStatuses(row.status).length > 0 && <select className="filter-select" aria-label={"Move " + row.title} style={{ width: "100%" }} value="" disabled={busy} onChange={(e) => { if (e.target.value) onStatus(row, e.target.value); }}><option value="">Move to…</option>{nextTaskStatuses(row.status).map((key) => <option key={key} value={key}>{label(key)}</option>)}</select>}
            </article>)}
          {tasks.length > limit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimits((prev) => ({ ...prev, [status]: limit + 20 }))}>Show {Math.min(20, tasks.length - limit)} more</button>}
        </div>
      </section>;
    })}
  </div></div>;
}

export default function Tasks({ onNotify, onTasksChanged }) {
  const [user] = useState(readUser);
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const canManage = roles.some((role) => ["org_admin", "manager"].includes(role));
  const canRead = canManage || roles.includes("employee");
  const scoped = Boolean(user?.employee_id);
  const { data, errors, loading, refresh } = useWorkspace(canRead);
  const [view, setView] = useState("board");
  const [search, setSearch] = useState("");
  const [project, setProject] = useState("all");
  const [assignee, setAssignee] = useState("all");
  const [priority, setPriority] = useState("all");
  const [status, setStatus] = useState("all");
  const [deadline, setDeadline] = useState("all");
  const [sort, setSort] = useState("due");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const employees = new Map(data.employees.map((row) => [getRecordId(row), row]));
  const projects = new Map(data.projects.map((row) => [getRecordId(row), row]));
  const nameOf = (id) => employeeName(employees.get(id), id);
  const projectName = (id) => projects.get(id)?.name || id || "Unknown project";
  const canMove = (row) => canManage && (!scoped || row.assignee_id === user.employee_id) && !errors.projects && Boolean(openProject(projects.get(row.project_id)));
  const canEdit = (row) => canMove(row) && !errors.employees;
  function filter(setter, value) { setter(value); setPage(1); }
  function clear() { setSearch(""); setProject("all"); setAssignee("all"); setPriority("all"); setStatus("all"); setDeadline("all"); setSort("due"); setPage(1); }
  function close() { if (!lock.current) { setDialog(null); setError(""); } }
  function open(kind, row = null, next = "") {
    if (kind === "edit" && row && !canEdit(row)) return;
    if (kind === "status" && (!canMove(row) || !nextTaskStatuses(row.status).includes(next))) return;
    setError("");
    if (kind === "edit") setForm({ title: row?.title || "", description: row?.description || "", project_id: row?.project_id || (project !== "all" && openProject(projects.get(project)) ? project : ""), assignee_id: row?.assignee_id || "", due_date: day(row?.due_date) || today(), priority: row?.priority || "medium" });
    if (kind === "status") setForm({ status: next, confirmed: false });
    setDialog({ kind, row });
  }
  async function save(operation, message) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      await operation(); setDialog(null); refresh();
      onTasksChanged?.(); onNotify?.(message, "success");
    } catch (err) { setError((err.message || "Unable to save task.") + " If the request failed after saving, close and refresh before retrying."); }
    finally { lock.current = false; setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    if (!dialog || lock.current) return;
    const id = getRecordId(dialog.row);
    try {
      if (dialog.kind === "edit") {
        const payload = taskPayload(form, Boolean(id), data.projects, data.employees);
        return save(() => apiRequest(id ? "/tasks/" + id : "/tasks/", { method: id ? "PUT" : "POST", body: payload }), id ? "Task updated." : "Task created.");
      }
      if (dialog.kind === "status") {
        if (!canMove(dialog.row) || !nextTaskStatuses(dialog.row.status).includes(form.status)) throw new Error("This transition is not available.");
        if (["completed", "cancelled"].includes(form.status) && !form.confirmed) throw new Error("Confirm this final status.");
        return save(() => apiRequest("/tasks/" + id + "/status", { method: "PATCH", body: { status: form.status } }), "Task status updated.");
      }
    } catch (err) { setError(err.message); }
  }
  const q = search.trim().toLowerCase();
  const filtered = data.tasks.filter((row) =>
    (project === "all" || row.project_id === project) && (assignee === "all" || row.assignee_id === assignee) &&
    (priority === "all" || row.priority === priority) && (status === "all" || row.status === status) &&
    (deadline === "all" || (deadline === "late" ? overdue(row) : deadline === "today" ? isOpen(row) && day(row.due_date) === today() : isOpen(row) && day(row.due_date) > today())) &&
    [row.public_code, row.title, row.description, nameOf(row.assignee_id), projectName(row.project_id)].some((value) => String(value || "").toLowerCase().includes(q)));
  if (sort === "due") filtered.sort((a, b) => (day(a.due_date) || "9999").localeCompare(day(b.due_date) || "9999"));
  if (sort === "priority") filtered.sort((a, b) => (RANK[a.priority] ?? 4) - (RANK[b.priority] ?? 4) || day(a.due_date).localeCompare(day(b.due_date)));
  if (sort === "name") filtered.sort((a, b) => a.title.localeCompare(b.title));
  const actualPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((actualPage - 1) * PAGE_SIZE, actualPage * PAGE_SIZE);
  const button = (text, handler, primary = false, disabled = false) => <button type="button" className={"btn btn-" + (primary ? "primary" : "secondary") + " btn-sm"} disabled={busy || disabled} onClick={handler}>{text}</button>;
  const controls = (row) => <div className="table-actions">{button("Details", () => open("details", row))}
    {canManage && button("Edit", () => open("edit", row), false, !canEdit(row))}
    {canMove(row) && nextTaskStatuses(row.status).length > 0 && button("Move", () => open("status", row, nextTaskStatuses(row.status)[0]), true)}
  </div>;
  const columns = [
    { key: "title", label: "Task", render: (row) => <strong style={WRAP}>{row.title} {row.public_code}</strong> },
    { key: "project", label: "Project", render: (row) => projectName(row.project_id) },
    { key: "assignee", label: "Assignee", render: (row) => nameOf(row.assignee_id) },
    { key: "priority", label: "Priority", render: (row) => <StatusBadge status={row.priority}/> },
    { key: "due", label: "Deadline", render: (row) => <span style={{ color: overdue(row) ? "var(--red)" : "var(--text)" }}>{dueText(row)}</span> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
    { key: "actions", label: "Actions", render: controls },
  ];
  const canCreate = canManage && !loading && !errors.tasks && !errors.projects && !errors.employees && data.projects.some((row) => openProject(row) && assignmentOptions(row, data.employees).length > 0);
  const unavailableStatusCount = filtered.filter((row) => !TASK_STATES.includes(row.status)).length;
  if (!canRead) return <div className="page-section"><h1>Tasks</h1><div className="panel-card">Your current role does not have task access.</div></div>;
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>Task management</h1><p className="page-subtitle">Prioritize work, track deadlines and move tasks through each stage.</p></div><div className="page-actions">{button("Refresh", refresh, false, loading)}{canManage && button("+ New task", () => open("edit"), true, !canCreate)}</div></header>
    <div style={GRID}>
      <Tile label={scoped ? "My assigned tasks" : "Total tasks"} value={loading || errors.tasks ? "—" : data.tasks.length} tone="blue"/>
      <Tile label="In progress" value={loading || errors.tasks ? "—" : data.tasks.filter((row) => row.status === "in_progress").length}/>
      <Tile label="Completed" value={loading || errors.tasks ? "—" : data.tasks.filter((row) => row.status === "completed").length} tone="green"/>
      <Tile label="Overdue open tasks" value={loading || errors.tasks ? "—" : data.tasks.filter((row) => overdue(row)).length} tone="red"/>
    </div>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <ErrorMessage message={errors.tasks} onRetry={refresh}/>
      {errors.projects && <p style={{ color: "var(--amber)" }}>Projects: {errors.projects}. Task changes are disabled.</p>}
      {errors.employees && <p style={{ color: "var(--amber)" }}>Employee directory: {errors.employees}. Task assignment is disabled.</p>}
      {scoped && <p style={MUTED}>The current backend returns only tasks assigned to your linked employee profile.</p>}
      {canManage && !loading && !canCreate && !errors.tasks && !errors.projects && !errors.employees && <p style={MUTED}>Create a planned or active project with an eligible team member before adding tasks.</p>}
      {!errors.tasks && <>
        <div className="toolbar" style={{ alignItems: "end", gap: 10, marginBottom: 14 }}>
          <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder="Search task, project or employee"/>
          <Filter title="Project" value={project} options={[["all", "All projects"], ...[...new Set([...data.projects.map(getRecordId), ...data.tasks.map((row) => row.project_id)])].map((id) => [id, projectName(id)])]} onChange={(v) => filter(setProject, v)}/>
          <Filter title="Assignee" value={assignee} options={[["all", "All assignees"], ...[...new Set(data.tasks.map((row) => row.assignee_id))].map((id) => [id, nameOf(id)])]} onChange={(v) => filter(setAssignee, v)}/>
          <Filter title="Priority" value={priority} options={[["all", "All priorities"], ...PRIORITIES.map((key) => [key, label(key)])]} onChange={(v) => filter(setPriority, v)}/>
          <Filter title="Status" value={status} options={[["all", "All statuses"], ...TASK_STATES.map((key) => [key, label(key)])]} onChange={(v) => filter(setStatus, v)}/>
          <Filter title="Deadline" value={deadline} options={[["all", "All deadlines"], ["late", "Overdue"], ["today", "Due today"], ["upcoming", "Upcoming open tasks"]]} onChange={(v) => filter(setDeadline, v)}/>
          <Filter title="Sort" value={sort} options={[["due", "Earliest due date"], ["priority", "Highest priority"], ["newest", "Newest"], ["name", "Task name"]]} onChange={(v) => filter(setSort, v)}/>
          {button("Clear", clear)}
        </div>
        <div className="toolbar" style={{ marginBottom: 14 }}><div className="tabs-bar">{[["board", "Kanban board"], ["list", "List view"]].map(([key, text]) => <button key={key} type="button" className={"tab-btn " + (view === key ? "active" : "")} aria-pressed={view === key} onClick={() => setView(key)}>{text}</button>)}</div>
          {button("Export CSV", () => exportCsv("tasks-" + today() + ".csv", [["Task", "Project", "Assignee", "Priority", "Due date", "Status"], ...filtered.map((row) => [row.title, projectName(row.project_id), nameOf(row.assignee_id), row.priority, row.due_date, row.status])]), false, loading || !filtered.length)}
        </div>
        {view === "list" || loading || !filtered.length ? <><DataTable columns={columns} rows={visible} loading={loading} emptyTitle="No matching tasks" emptyDescription="Try clearing the filters or creating a task."/><Pagination page={actualPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/></> :
          <>
            {canManage && <p style={MUTED}>Drag a task to an allowed column, or use its Move to menu. Final transitions require confirmation.</p>}
            {unavailableStatusCount > 0 && <p style={{ color: "var(--amber)" }}>{unavailableStatusCount} task(s) have an unknown status; use List view to see them.</p>}
            <Board rows={filtered} projectName={projectName} nameOf={nameOf} canManage={canManage} busy={busy} onDetails={(row) => open("details", row)} onEdit={(row) => open("edit", row)} onStatus={(row, key) => open("status", row, key)} canEdit={canEdit} canMove={canMove}/>
          </>}
      </>}
    </section>
    {dialog && <Modal isOpen title={dialog.kind === "details" ? "Task details" : dialog.kind === "status" ? "Move task" : dialog.row ? "Edit task" : "New task"} size={dialog.kind === "status" ? "md" : "lg"} onClose={close}
      footer={<>{button(dialog.kind === "details" ? "Close" : "Cancel", close)}{dialog.kind !== "details" && <button type="submit" form="task-form" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : dialog.kind === "status" ? "Update status" : "Save task"}</button>}</>}>
      <ErrorMessage message={error}/>
      {dialog.kind === "details" ? <div style={{ display: "grid", gap: 14 }}>
        <section style={PANEL}><div className="table-actions"><StatusBadge status={dialog.row.status}/><StatusBadge status={dialog.row.priority}/></div><h3 style={WRAP}>{dialog.row.title} {dialog.row.public_code}</h3><p style={{ ...WRAP, whiteSpace: "pre-wrap" }}>{dialog.row.description || "No description"}</p>
          <div style={GRID}><div><span style={MUTED}>Project</span><p style={WRAP}>{projectName(dialog.row.project_id)}</p></div><div><span style={MUTED}>Assignee</span><p style={WRAP}>{nameOf(dialog.row.assignee_id)}</p></div><div><span style={MUTED}>Deadline</span><p>{dueText(dialog.row)}</p></div></div>
          {canManage && !canMove(dialog.row) && <p style={MUTED}>This task cannot be modified with your current access or project status.</p>}
        </section>
        <History history={dialog.row.status_history}/>{controls(dialog.row)}
      </div> : <form id="task-form" className="form-grid" onSubmit={submit}><fieldset disabled={busy} style={{ padding: 0, margin: 0, border: 0, minWidth: 0, gridColumn: "1 / -1" }}><div className="form-grid">
        {dialog.kind === "edit" ? <TaskFields form={form} setForm={setForm} projects={data.projects} employees={data.employees} isEdit={Boolean(dialog.row)}/> : <>
          <div className="full-width" style={PANEL}><h3 style={WRAP}>{dialog.row.title} {dialog.row.public_code}</h3><StatusBadge status={dialog.row.status}/></div>
          <Field label="Move to" wide><select value={form.status} onChange={(e) => setForm({ status: e.target.value, confirmed: false })}>{nextTaskStatuses(dialog.row.status).map((key) => <option key={key} value={key}>{label(key)}</option>)}</select></Field>
          {["completed", "cancelled"].includes(form.status) && <><p className="full-width" style={{ color: "var(--amber)" }}>This is a final task status. The current backend does not allow reopening completed or cancelled tasks.</p><label className="full-width"><input type="checkbox" required checked={form.confirmed} onChange={(e) => setForm({ ...form, confirmed: e.target.checked })}/> Confirm final task status</label></>}
        </>}
      </div></fieldset></form>}
    </Modal>}
  </div>;
}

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
const BATCH_LIMIT = 100;
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 145px), 1fr))", gap: 12 };
const PANEL = { padding: 16, background: "var(--surface-alt)", border: "1px solid var(--border)", borderRadius: 12, minWidth: 0 };
const MUTED = { color: "var(--text-muted)", fontSize: 12 };
const WRAP = { overflowWrap: "anywhere", minWidth: 0 };
const TYPES = { task_assigned: "Task assignment", task_status_changed: "Task status change" };

function readUser() { try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); } catch { return null; } }
function validId(value) { return /^[a-fA-F0-9]{24}$/.test(String(value || "")); }
function typeKey(row) { return String(row.notification_type || row.type || row.event_type || "other"); }
function typeLabel(row) { const key = typeKey(row); return TYPES[key] || key.replaceAll("_", " "); }
function isRead(row) { return row.is_read === true; }
function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
}
function ageLabel(value, now = Date.now()) {
  if (!value) return "Unknown time";
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "Unknown time";
  if (time > now) return dateLabel(value);
  const mins = Math.floor((now - time) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + " min ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + " hr ago";
  const days = Math.floor(hours / 24);
  return days < 7 ? days + " d ago" : dateLabel(value);
}
function filterRows(rows, search, status, type) {
  const q = search.trim().toLowerCase();
  return rows.filter((row) => (status === "all" || (status === "read" ? isRead(row) : !isRead(row))) &&
    (type === "all" || typeKey(row) === type) &&
    [row.public_code, row.title, row.message, typeKey(row), typeLabel(row), row.related_task_id].some((value) => String(value || "").toLowerCase().includes(q)));
}
async function readInbox(signal, userId) {
  const map = new Map();
  for (let skip = 0; skip <= 5000; skip += 100) {
    const data = await apiRequest("/notifications/" + buildQueryString({ skip, limit: 100, unread_only: false }), { signal });
    if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || data.total < 0) throw new Error("Unexpected notification API response.");
    if (data.total > 5000 || skip + data.items.length > 5000) throw new Error("Inbox exceeds 5,000 notifications. Server-side search and pagination are required.");
    for (const row of data.items) {
      const id = getRecordId(row);
      if (!validId(id) || (userId && row.recipient_user_id !== userId)) throw new Error("Invalid notification recipient or identifier.");
      map.set(id, row);
    }
    if (skip + data.items.length >= data.total) {
      if (map.size !== data.total) throw new Error("Inbox changed during loading. Please refresh.");
      return [...map.values()];
    }
    if (data.items.length < 100) throw new Error("Inbox changed during loading. Please refresh.");
  }
  throw new Error("Unable to retrieve the complete inbox.");
}
function Tile({ label, value, tone = "text" }) {
  return <div style={PANEL}><span style={MUTED}>{label}</span><strong style={{ display: "block", marginTop: 8, fontSize: 26, color: "var(--" + tone + ")" }}>{value}</strong></div>;
}
function Btn({ children, onClick, disabled = false, primary = false }) {
  return <button type="button" className={"btn btn-" + (primary ? "primary" : "secondary") + " btn-sm"} disabled={disabled} onClick={onClick}>{children}</button>;
}

export default function Notifications({ onNotify }) {
  const [user] = useState(readUser);
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState("inbox");
  const [page, setPage] = useState(1);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState("");
  const [progress, setProgress] = useState(null);
  const lock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    readInbox(controller.signal, user?.id).then((rows) => {
      if (!controller.signal.aborted) setSnapshot({ version, rows, error: "", updated: Date.now() });
    }).catch((err) => {
      if (!controller.signal.aborted) setSnapshot((prev) => ({ version, rows: prev?.rows || [], error: err.message || "Unable to load notifications.", updated: prev?.updated }));
    });
    return () => controller.abort();
  }, [version, user?.id]);
  useEffect(() => {
    if (!autoRefresh || dialog) return;
    const timer = window.setInterval(() => { if (!lock.current && document.visibilityState === "visible") setVersion((n) => n + 1); }, 60000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, dialog]);

  const loading = snapshot?.version !== version;
  const data = snapshot?.rows || [];
  const error = loading ? "" : snapshot?.error || "";
  const unread = data.filter((row) => !isRead(row));
  const categories = [...new Set(data.map(typeKey))].sort();
  const filtered = filterRows(data, search, status, type);
  if (sort === "oldest") filtered.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  if (sort === "unread") filtered.sort((a, b) => Number(isRead(a)) - Number(isRead(b)) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
  if (sort === "newest") filtered.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const actualPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((actualPage - 1) * PAGE_SIZE, actualPage * PAGE_SIZE);
  const matchingUnread = filtered.filter((row) => !isRead(row));
  const visibleUnread = visible.filter((row) => !isRead(row));
  const current = dialog?.type === "details" ? data.find((row) => getRecordId(row) === dialog.id) : null;
  const refresh = () => setVersion((n) => n + 1);
  function filter(setter, value) { setter(value); setPage(1); }
  function clear() { setSearch(""); setStatus("all"); setType("all"); setSort("newest"); setPage(1); }
  function close() { if (!lock.current) setDialog(null); }
  function open(row) { setDialog({ type: "details", id: getRecordId(row) }); }
  function bulk(rows, title) {
    const targets = rows.filter((row) => !isRead(row)).slice(0, BATCH_LIMIT).map(getRecordId);
    if (targets.length) { setMutationError(""); setDialog({ type: "bulk", title, ids: targets }); }
  }
  async function markRead(ids) {
    if (lock.current || loading || error) return;
    const targets = [...new Set(ids)].filter((id) => validId(id) && data.some((row) => getRecordId(row) === id && !isRead(row))).slice(0, BATCH_LIMIT);
    if (!targets.length) return;
    lock.current = true; setBusy(true); setMutationError(""); setProgress({ done: 0, total: targets.length });
    const saved = new Map(), failures = [];
    try {
      // API supports one notification per request. Limit concurrency and acknowledge partial failures.
      for (let offset = 0; offset < targets.length; offset += 5) {
        const batch = targets.slice(offset, offset + 5);
        const results = await Promise.allSettled(batch.map((id) => apiRequest("/notifications/" + id + "/read", { method: "PATCH" })));
        results.forEach((res, index) => {
          const id = batch[index];
          if (res.status === "fulfilled" && getRecordId(res.value) === id && res.value.is_read === true) saved.set(id, res.value);
          else failures.push(res.status === "rejected" ? res.reason?.message || "Request failed." : "Unexpected update result.");
        });
        setProgress({ done: offset + batch.length, total: targets.length });
      }
      setSnapshot((prev) => prev ? { ...prev, rows: prev.rows.map((row) => saved.get(getRecordId(row)) || row) } : prev);
      if (failures.length) {
        const message = saved.size + " marked read; " + failures.length + " failed. " + failures[0];
        setMutationError(message);
        onNotify?.(message, "error");
      } else onNotify?.(saved.size === 1 ? "Notification marked as read." : saved.size + " notifications marked as read.", "success");
      if (dialog?.type === "bulk") setDialog(null);
      refresh();
    } finally { lock.current = false; setBusy(false); setProgress(null); }
  }

  const disabled = busy || loading || Boolean(error);
  const controls = (row, includeDetails = true) => <div className="table-actions">
    {includeDetails && <Btn disabled={busy} onClick={() => open(row)}>View</Btn>}
    {!isRead(row) && <Btn primary disabled={disabled} onClick={() => markRead([getRecordId(row)])}>Mark read</Btn>}
  </div>;
  const columns = [
    { key: "title", label: "Notification", render: (row) => <div style={WRAP}><strong>{row.title || "Notification"} {row.public_code}</strong><div style={{ ...MUTED, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{row.message || "—"}</div></div> },
    { key: "type", label: "Type", render: typeLabel },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={isRead(row) ? "read" : "unread"}/> },
    { key: "received", label: "Received", render: (row) => dateLabel(row.created_at) },
    { key: "actions", label: "Actions", render: controls },
  ];
  const canShowCounts = Boolean(snapshot?.updated) && !error;
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>Notification center</h1><p className="page-subtitle">Your personal workspace alerts and task updates.</p></div><div className="page-actions">
      <Btn disabled={busy || loading} onClick={refresh}>Refresh</Btn>
      <Btn primary disabled={disabled || !unread.length} onClick={() => bulk(unread, unread.length > BATCH_LIMIT ? "Mark next " + BATCH_LIMIT + " unread" : "Mark all unread")}>{unread.length > BATCH_LIMIT ? "Mark next " + BATCH_LIMIT + " unread" : "Mark all read"}</Btn>
    </div></header>
    <div style={GRID}>
      <Tile label="Inbox total" value={canShowCounts ? data.length : "—"} tone="blue"/>
      <Tile label="Unread" value={canShowCounts ? unread.length : "—"} tone="amber"/>
      <Tile label="Read" value={canShowCounts ? data.length - unread.length : "—"} tone="green"/>
      <Tile label="Notification types" value={canShowCounts ? categories.length : "—"}/>
    </div>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <ErrorMessage message={error} onRetry={refresh}/>
      <ErrorMessage message={mutationError} onDismiss={() => setMutationError("")}/>
      <div className="toolbar" style={{ marginBottom: 14, gap: 12, alignItems: "center" }}><div className="tabs-bar">{[["all", "All"], ["unread", "Unread"], ["read", "Read"]].map(([key, label]) => <button type="button" key={key} aria-pressed={status === key} className={"tab-btn " + (status === key ? "active" : "")} onClick={() => filter(setStatus, key)}>{label}{key === "unread" && canShowCounts ? " (" + unread.length + ")" : ""}</button>)}</div>
        <label style={{ ...MUTED, display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)}/> Refresh every 60 sec while visible</label>
        {snapshot?.updated && <span style={MUTED}>Last fetched: {dateLabel(snapshot.updated)}</span>}
        {loading && <span role="status" style={MUTED}>Refreshing…</span>}
      </div>
      {!error && <>
        <div className="toolbar" style={{ alignItems: "end", gap: 12, marginBottom: 14 }}>
          <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder="Search notification or task"/>
          <label style={MUTED}>Type <select className="filter-select" value={type} onChange={(e) => filter(setType, e.target.value)}><option value="all">All types</option>{categories.map((key) => <option key={key} value={key}>{TYPES[key] || key.replaceAll("_", " ")}</option>)}</select></label>
          <label style={MUTED}>Sort <select className="filter-select" value={sort} onChange={(e) => filter(setSort, e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="unread">Unread first</option></select></label>
          <Btn onClick={clear}>Clear filters</Btn>
        </div>
        <div className="toolbar" style={{ marginBottom: 14 }}><div className="tabs-bar">{[["inbox", "Inbox"], ["list", "Table"]].map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} className={"tab-btn " + (view === key ? "active" : "")} onClick={() => setView(key)}>{label}</button>)}</div>
          <div className="table-actions"><Btn disabled={disabled || !visibleUnread.length} onClick={() => bulk(visibleUnread, "Mark current page read")}>Mark page read</Btn><Btn disabled={disabled || !matchingUnread.length} onClick={() => bulk(matchingUnread, "Mark matching notifications read")}>Mark matching ({Math.min(BATCH_LIMIT, matchingUnread.length)})</Btn></div>
        </div>
        {view === "list" || !visible.length ? <DataTable columns={columns} rows={visible} loading={loading && !snapshot} emptyTitle="No matching notifications" emptyDescription="You are all caught up, or try clearing the filters."/> : <div style={{ display: "grid", gap: 10 }}>
          {visible.map((row) => <article key={getRecordId(row)} style={{ ...PANEL, background: !isRead(row) ? "var(--surface-alt)" : "var(--surface)", borderLeft: "3px solid " + (!isRead(row) ? "var(--accent)" : "var(--border)"), display: "flex", alignItems: "start", flexWrap: "wrap", gap: 14 }}>
            <div aria-hidden="true" style={{ padding: 10, borderRadius: 10, background: "var(--accent-soft)", color: "var(--accent-text)", fontWeight: 700, fontSize: 11 }}>{typeKey(row).startsWith("task_") ? "TASK" : "ALERT"}</div>
            <div style={{ flex: "1 1 210px", ...WRAP }}><div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><strong>{row.title || "Notification"} {row.public_code}</strong><StatusBadge status={isRead(row) ? "read" : "unread"}/></div><p style={{ ...WRAP, margin: "6px 0", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>{row.message || "—"}</p><span style={MUTED}>{typeLabel(row)} · {ageLabel(row.created_at)}</span></div>
            {controls(row)}
          </article>)}
        </div>}
        <Pagination page={actualPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/>
      </>}
    </section>
    {dialog && <Modal isOpen title={dialog.type === "bulk" ? dialog.title : "Notification details"} size={dialog.type === "bulk" ? "sm" : "md"} onClose={close}
      footer={<><Btn disabled={busy} onClick={close}>{dialog.type === "bulk" ? "Cancel" : "Close"}</Btn>{dialog.type === "bulk" ? <Btn primary disabled={disabled} onClick={() => markRead(dialog.ids)}>{busy ? "Updating…" : "Confirm mark read"}</Btn> : current && !isRead(current) && <Btn primary disabled={disabled} onClick={() => markRead([getRecordId(current)])}>Mark read</Btn>}</>}>
      <ErrorMessage message={mutationError}/>
      {progress && <div role="status"><p>Updating {progress.done} of {progress.total} notifications…</p><progress value={progress.done} max={progress.total} style={{ width: "100%" }}/></div>}
      {dialog.type === "bulk" ? <p>Mark {dialog.ids.length} notification(s) as read? This will not delete the messages.</p> : current ? <div style={{ display: "grid", gap: 12 }}>
        <div style={PANEL}><StatusBadge status={isRead(current) ? "read" : "unread"}/><h3 style={WRAP}>{current.title || "Notification"}</h3><p style={MUTED}>{typeLabel(current)} · {dateLabel(current.created_at)}</p></div>
        <p style={{ ...WRAP, whiteSpace: "pre-wrap" }}>{current.message || "—"}</p>
        {current.related_task_id && <div style={PANEL}><strong>Related task</strong><p style={{ ...MUTED, ...WRAP }}>{current.related_task_id}</p><p style={MUTED}>Open the Tasks module to locate the task if your role has access.</p></div>}
        {current.read_at && <p style={MUTED}>Read on {dateLabel(current.read_at)}</p>}
      </div> : <p>This notification is no longer available.</p>}
    </Modal>}
  </div>;
}

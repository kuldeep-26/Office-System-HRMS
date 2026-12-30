import { useEffect, useRef, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import SearchBar from "../../components/common/SearchBar";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { apiRequest, buildQueryString, extractErrorMessage } from "../../services/api";
import { getRecordId } from "../../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1").replace(/\/+$/, "");
const CATEGORIES = ["identity", "education", "employment", "tax", "other"];
const TYPES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const PAGE_SIZE = 10;
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: 12 };
const PANEL = { background: "var(--surface-alt)", border: "1px solid var(--border)", borderRadius: 12, padding: 16, minWidth: 0 };
const MUTED = { color: "var(--text-muted)", fontSize: 12 };
const WRAP = { overflowWrap: "anywhere", minWidth: 0 };
function readUser() { try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); } catch { return null; } }
function extension(name) { const value = String(name || ""); const index = value.lastIndexOf("."); return index > 0 ? value.slice(index + 1).toLowerCase() : ""; }
function allowedType(name) { const ext = extension(name); return Object.hasOwn(TYPES, ext) ? TYPES[ext] : ""; }
function filename(row) { return row.original_filename || "Document"; }
function safeFilename(name) { return String(name || "document").split(/[\\/]/).pop().split("").filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join("") || "document"; }
function employeeName(row, id) { return [row?.full_name, row?.employee_code].filter(Boolean).join(" · ") || id || "Employee"; }
function categoryLabel(value) { return String(value || "unknown").replaceAll("_", " "); }
function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
}
function fileSize(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "—";
  return value >= 1048576 ? (value / 1048576).toFixed(2) + " MB" : value >= 1024 ? (value / 1024).toFixed(1) + " KB" : value + " B";
}
function validId(id) { return /^[a-fA-F0-9]{24}$/.test(String(id || "")); }
function checkFile(file) {
  if (!file) throw new Error("Choose a document first.");
  const type = allowedType(file.name);
  if (!type) throw new Error("Allowed formats: PDF, JPG, JPEG, PNG and DOCX.");
  if (!file.size) throw new Error("The selected file is empty.");
  if (file.size > MAX_FILE_SIZE) throw new Error("The maximum file size is 5 MB.");
  if (file.type && file.type !== type && file.type !== "application/octet-stream") throw new Error("File extension and content type do not match.");
  // Some systems omit MIME or report generic octet-stream. Normalize the upload MIME;
  // the server still validates the actual file signature and archive structure.
  return file.type === type ? file : new File([file], file.name, { type });
}
function previewType(row) {
  const type = allowedType(filename(row));
  return ["image/jpeg", "image/png", "application/pdf"].includes(type) && type === row.content_type ? type : "";
}
async function checkPreviewSignature(blob, type) {
  const bytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const signatures = { "application/pdf": [37,80,68,70,45], "image/jpeg": [255,216,255], "image/png": [137,80,78,71,13,10,26,10] };
  const signature = signatures[type];
  if (!signature || !signature.every((value, index) => bytes[index] === value)) throw new Error("File signature does not match the preview format. Download only if you trust the file.");
}
async function readEmployees(signal) {
  const map = new Map();
  for (let skip = 0; skip <= 5000; skip += 100) {
    const page = await apiRequest("/employees/" + buildQueryString({ skip, limit: 100 }), { signal });
    if (!Array.isArray(page)) throw new Error("Unexpected employee list response.");
    if (skip + page.length > 5000) throw new Error("Employee directory exceeds 5,000 records.");
    for (const row of page) { const id = getRecordId(row); if (!validId(id)) throw new Error("Invalid employee identifier."); map.set(id, row); }
    if (page.length < 100) return [...map.values()];
  }
  throw new Error("Unable to load the complete employee directory.");
}
async function readDocuments(employeeId, signal) {
  const rows = new Map();
  for (let skip = 0; skip <= 5000; skip += 100) {
    const page = await apiRequest("/documents/" + employeeId + buildQueryString({ skip, limit: 100 }), { signal });
    if (!Array.isArray(page?.documents) || !Number.isInteger(page.total) || page.total < 0) throw new Error("Unexpected document list response.");
    if (page.total > 5000 || skip + page.documents.length > 5000) throw new Error("This employee has more than 5,000 documents. Server-side filtering is required.");
    for (const row of page.documents) {
      const id = getRecordId(row);
      if (!validId(id) || row.employee_id !== employeeId) throw new Error("Invalid document record in employee response.");
      rows.set(id, row);
    }
    if (skip + page.documents.length >= page.total) {
      if (rows.size !== page.total) throw new Error("Document list changed while loading. Refresh to try again.");
      return [...rows.values()];
    }
    if (page.documents.length < 100) throw new Error("Document list changed while loading. Refresh to try again.");
  }
  throw new Error("Unable to retrieve the full document list.");
}
async function privateFile(row, signal) {
  const id = getRecordId(row);
  if (!validId(id)) throw new Error("Invalid document ID.");
  const token = sessionStorage.getItem("access_token");
  if (!token) throw new Error("Please sign in again to access this document.");
  let response;
  try {
    response = await fetch(API_BASE + "/documents/" + id + "/download", { headers: { Authorization: "Bearer " + token }, signal, cache: "no-store", redirect: "error" });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Error("Could not connect to the document server.", { cause: err });
  }
  if (!response.ok) {
    let data = null;
    try { data = await response.json(); } catch { /* non-JSON error */ }
    throw new Error(extractErrorMessage(data, response.status === 401 ? "Session expired. Please sign in again." : "Unable to retrieve document."));
  }
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (type !== row.content_type || type !== allowedType(filename(row))) throw new Error("Unexpected file content type. Contact your administrator.");
  const reported = Number(response.headers.get("content-length"));
  if (reported > MAX_FILE_SIZE) throw new Error("Document exceeds the supported 5 MB limit.");
  const blob = await response.blob();
  if (!blob.size || blob.size > MAX_FILE_SIZE) throw new Error("Unexpected document size.");
  return blob;
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = safeFilename(name); document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Tile({ label, value, tone = "text" }) {
  return <div style={PANEL}><span style={MUTED}>{label}</span><strong style={{ display: "block", marginTop: 8, fontSize: 25, color: "var(--" + tone + ")", ...WRAP }}>{value}</strong></div>;
}
function Btn({ children, onClick, disabled = false, primary = false, danger = false }) {
  return <button type="button" className={"btn btn-" + (danger ? "danger" : primary ? "primary" : "secondary") + " btn-sm"} disabled={disabled} onClick={onClick}>{children}</button>;
}
function Category({ value }) {
  const tone = ({ identity: "blue", education: "green", employment: "accent-text", tax: "amber" })[value] || "text-muted";
  return <span style={{ fontSize: 12, textTransform: "capitalize", borderRadius: 20, padding: "4px 8px", background: "var(--surface)", border: "1px solid var(--border)", color: "var(--" + tone + ")" }}>{categoryLabel(value)}</span>;
}
function PrivatePreview({ row }) {
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const type = previewType(row);
  useEffect(() => {
    if (!type) return;
    const controller = new AbortController();
    let url = "";
    privateFile(row, controller.signal).then(async (blob) => {
      await checkPreviewSignature(blob, type);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setSnapshot({ attempt, url, error: "" });
    }).catch((err) => {
      if (!controller.signal.aborted) setSnapshot({ attempt, url: "", error: err.message });
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [row, type, attempt]);
  if (!type) return <div style={PANEL}><p style={MUTED}>Inline preview is available for supported images and PDF documents. Download this file to open it in your own application.</p></div>;
  if (snapshot?.attempt !== attempt) return <p role="status">Loading private preview…</p>;
  if (snapshot.error) return <ErrorMessage message={snapshot.error} onRetry={() => setAttempt((n) => n + 1)}/>;
  return <div style={{ ...PANEL, padding: 10, textAlign: "center" }}>
    {type === "application/pdf" ? <><iframe title="Private PDF preview" sandbox="" referrerPolicy="no-referrer" src={snapshot.url} style={{ width: "100%", height: "min(55vh, 480px)", border: 0, background: "var(--surface)" }}/><p style={MUTED}>If your browser blocks the sandboxed PDF viewer, use Download below.</p></> :
      <img alt={filename(row)} src={snapshot.url} style={{ maxWidth: "100%", maxHeight: "55vh", objectFit: "contain", borderRadius: 6 }} />}
  </div>;
}

export default function Documents({ user: suppliedUser, onNotify }) {
  const [storedUser] = useState(readUser);
  const user = suppliedUser || storedUser;
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const staffAccess = roles.some((role) => ["org_admin", "hr_manager"].includes(role));
  const ownAccess = roles.includes("employee") && validId(user?.employee_id);
  const canRead = staffAccess || ownAccess;
  const canUpload = staffAccess;
  const canDelete = roles.includes("org_admin");
  const [employeeSnapshot, setEmployeeSnapshot] = useState(null);
  const [employeeVersion, setEmployeeVersion] = useState(0);
  const [selection, setSelection] = useState(staffAccess ? "" : user?.employee_id || "");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState("cards");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({ file: null, category: "identity", description: "" });
  const [formError, setFormError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState("");
  const [dragging, setDragging] = useState(false);
  const lock = useRef(false), downloadLock = useRef(null), fileInput = useRef(null);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    readEmployees(controller.signal).then((rows) => {
      if (controller.signal.aborted) return;
      setEmployeeSnapshot({ version: employeeVersion, rows, error: "" });
    }).catch((err) => { if (!controller.signal.aborted) setEmployeeSnapshot({ version: employeeVersion, rows: [], error: err.message }); });
    return () => controller.abort();
  }, [canRead, employeeVersion]);
  const employeeLoading = employeeSnapshot?.version !== employeeVersion;
  const employees = employeeLoading ? [] : employeeSnapshot.rows;
  const employeeError = employeeLoading ? "" : employeeSnapshot.error;
  const eligible = employees.filter((row) => row.status === "active" && (staffAccess || getRecordId(row) === user?.employee_id));
  const selectedId = staffAccess ? selection || getRecordId(eligible[0]) : user?.employee_id || "";
  const selected = eligible.find((row) => getRecordId(row) === selectedId);
  const allowedSelection = validId(selectedId) && (staffAccess ? Boolean(selected) : !employeeLoading && (!employeeError ? Boolean(selected) : ownAccess));
  useEffect(() => {
    if (!canRead || !allowedSelection) return;
    const controller = new AbortController();
    readDocuments(selectedId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setSnapshot({ employeeId: selectedId, version, rows, error: "" });
    }).catch((err) => { if (!controller.signal.aborted) setSnapshot({ employeeId: selectedId, version, rows: [], error: err.message }); });
    return () => controller.abort();
  }, [canRead, selectedId, allowedSelection, version]);
  useEffect(() => () => downloadLock.current?.abort(), []);
  const loading = Boolean(allowedSelection && (snapshot?.employeeId !== selectedId || snapshot?.version !== version));
  const data = !allowedSelection || loading ? [] : snapshot?.rows || [];
  const error = !allowedSelection || loading ? "" : snapshot?.error || "";
  const employeeOptions = eligible.filter((row) => getRecordId(row) === selectedId || employeeName(row, getRecordId(row)).toLowerCase().includes(employeeSearch.toLowerCase()));
  const q = search.trim().toLowerCase();
  const filtered = data.filter((row) => (category === "all" || row.category === category) && [row.public_code, filename(row), row.category, row.description, row.content_type].some((value) => String(value || "").toLowerCase().includes(q)));
  if (sort === "name") filtered.sort((a, b) => filename(a).localeCompare(filename(b)));
  if (sort === "size") filtered.sort((a, b) => (b.file_size || 0) - (a.file_size || 0));
  const actualPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((actualPage - 1) * PAGE_SIZE, actualPage * PAGE_SIZE);
  const refresh = () => setVersion((n) => n + 1);
  function filter(setter, value) { setter(value); setPage(1); }
  function clear() { setSearch(""); setCategory("all"); setSort("newest"); setPage(1); }
  function close() { if (!lock.current) { setDialog(null); setFormError(""); setDragging(false); } }
  function open(type, row = null) {
    setFormError(""); setConfirmed(false); setDragging(false);
    setForm({ file: null, category: "identity", description: "" });
    setDialog({ type, row, employeeId: selectedId });
  }
  function pick(file) {
    setFormError("");
    try { setForm((prev) => ({ ...prev, file: checkFile(file) })); }
    catch (err) { setForm((prev) => ({ ...prev, file: null })); setFormError(err.message); }
  }
  async function download(row) {
    if (downloadLock.current || lock.current) return;
    const controller = new AbortController(); downloadLock.current = controller;
    setDownloading(getRecordId(row)); setFormError("");
    try { const blob = await privateFile(row, controller.signal); if (!controller.signal.aborted) saveBlob(blob, filename(row)); }
    catch (err) { if (!controller.signal.aborted) onNotify?.(err.message, "error"); }
    finally { if (downloadLock.current === controller) { downloadLock.current = null; setDownloading(""); } }
  }
  async function submit(event) {
    event.preventDefault();
    if (!dialog || lock.current) return;
    setFormError("");
    let path, method, body, message;
    try {
      if (dialog.type === "upload") {
        if (!canUpload || dialog.employeeId !== selectedId || !allowedSelection) throw new Error("Select an active employee.");
        const file = checkFile(form.file);
        if (!CATEGORIES.includes(form.category)) throw new Error("Choose a valid document category.");
        if (form.description.trim().length > 500) throw new Error("Description must be 500 characters or less.");
        body = new FormData(); body.append("file", file); body.append("category", form.category);
        if (form.description.trim()) body.append("description", form.description.trim());
        path = "/documents/" + dialog.employeeId + "/upload"; method = "POST"; message = "Document uploaded.";
      } else if (dialog.type === "delete") {
        if (!canDelete || !confirmed || !validId(getRecordId(dialog.row))) throw new Error("Confirm permanent document deletion.");
        path = "/documents/" + getRecordId(dialog.row); method = "DELETE"; message = "Document deleted.";
      } else return;
    } catch (err) { setFormError(err.message); return; }
    lock.current = true; setBusy(true);
    try { await apiRequest(path, { method, body }); setDialog(null); refresh(); onNotify?.(message, "success"); }
    catch (err) { setFormError((err.message || "Unable to complete this action.") + " Refresh the employee record before retrying if the request outcome is uncertain."); }
    finally { lock.current = false; setBusy(false); }
  }
  const controls = (row, includeView = true) => <div className="table-actions">
    {includeView && <Btn disabled={busy} onClick={() => open("details", row)}>View</Btn>}
    <Btn disabled={busy || Boolean(downloading)} onClick={() => download(row)}>{downloading === getRecordId(row) ? "Downloading…" : "Download"}</Btn>
    {canDelete && <Btn danger disabled={busy || Boolean(downloading)} onClick={() => open("delete", row)}>Delete</Btn>}
  </div>;
  const columns = [
    { key: "file", label: "File", render: (row) => <div style={WRAP}><strong>{filename(row)} {row.public_code}</strong><div style={MUTED}>{extension(filename(row)).toUpperCase()}</div></div> },
    { key: "category", label: "Category", render: (row) => <Category value={row.category}/> },
    { key: "size", label: "Size", render: (row) => fileSize(row.file_size) },
    { key: "date", label: "Uploaded", render: (row) => dateLabel(row.created_at) },
    { key: "actions", label: "Actions", render: controls },
  ];
  if (!canRead) return <div className="page-section"><h1>Documents</h1><div className="panel-card">Your current role does not have access to employee documents.</div></div>;
  const countAvailable = allowedSelection && !loading && !error;
  const sizeKnown = data.every((row) => Number.isFinite(row.file_size));
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>Employee documents</h1><p className="page-subtitle">Private employee records, uploads and downloads.</p></div><div className="page-actions">
      <Btn disabled={busy || loading || employeeLoading} onClick={() => { setEmployeeVersion((n) => n + 1); refresh(); }}>Refresh</Btn>
      {canUpload && <Btn primary disabled={busy || loading || !allowedSelection} onClick={() => open("upload")}>+ Upload document</Btn>}
    </div></header>
    <div style={PANEL}><div className="toolbar" style={{ alignItems: "end", gap: 12 }}>
      {staffAccess && <><SearchBar value={employeeSearch} onChange={setEmployeeSearch} placeholder="Find employee"/><label style={{ display: "grid", gap: 5, flex: "1 1 220px", ...MUTED }}>Employee<select className="filter-select" style={{ width: "100%", minWidth: 0 }} disabled={busy || employeeLoading || Boolean(dialog)} value={selectedId} onChange={(e) => { setSelection(e.target.value); clear(); }}><option value="">Select active employee</option>{employeeOptions.map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{employeeName(row, getRecordId(row))}</option>)}</select></label></>}
      <div style={WRAP}><strong>{allowedSelection ? employeeName(selected, selectedId) : employeeLoading ? "Loading employees…" : "No active employee selected"}</strong><p style={MUTED}>The current API lists documents for active employees only.</p></div>
    </div><ErrorMessage message={employeeError}/>{selection && !allowedSelection && !employeeLoading && staffAccess && <Btn onClick={() => { setSelection(""); clear(); }}>Choose first available employee</Btn>}</div>
    <div style={GRID}><Tile label="Documents" value={countAvailable ? data.length : "—"} tone="blue"/><Tile label="Categories used" value={countAvailable ? new Set(data.map((row) => row.category).filter(Boolean)).size : "—"}/><Tile label="PDF / image previews" value={countAvailable ? data.filter(previewType).length : "—"} tone="green"/><Tile label="Total file size" value={countAvailable && sizeKnown ? fileSize(data.reduce((sum, row) => sum + row.file_size, 0)) : "—"}/></div>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <ErrorMessage message={error} onRetry={refresh}/>
      {!error && <>
        <div className="toolbar" style={{ alignItems: "end", gap: 12, marginBottom: 14 }}>
          <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder="Search filename or description"/>
          <label style={MUTED}>Category <select className="filter-select" value={category} onChange={(e) => filter(setCategory, e.target.value)}><option value="all">All categories</option>{CATEGORIES.map((value) => <option key={value} value={value}>{categoryLabel(value)}</option>)}</select></label>
          <label style={MUTED}>Sort <select className="filter-select" value={sort} onChange={(e) => filter(setSort, e.target.value)}><option value="newest">Newest</option><option value="name">Name A–Z</option><option value="size">Largest file</option></select></label>
          <Btn onClick={clear}>Clear filters</Btn>
        </div>
        <div className="tabs-bar" style={{ marginBottom: 16 }}>{[["cards", "Cards"], ["list", "Table"]].map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} className={"tab-btn " + (view === key ? "active" : "")} onClick={() => setView(key)}>{label}</button>)}</div>
        {view === "list" || loading || employeeLoading || !visible.length ? <DataTable columns={columns} rows={visible} loading={loading || employeeLoading} emptyTitle={allowedSelection ? "No matching documents" : "Select an active employee"} emptyDescription={allowedSelection ? "Upload a document or clear your filters." : "Employee records will appear after selection."}/> :
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 12 }}>
            {visible.map((row) => <article key={getRecordId(row)} style={{ ...PANEL, display: "grid", gap: 12 }}><div style={{ display: "flex", alignItems: "start", gap: 10 }}>
              <div aria-hidden="true" style={{ padding: 12, borderRadius: 10, background: "var(--accent-soft)", color: "var(--accent-text)", fontWeight: 700, fontSize: 12 }}>{extension(filename(row)).toUpperCase()}</div>
              <div style={WRAP}><strong>{filename(row)} {row.public_code}</strong><div style={MUTED}>{fileSize(row.file_size)}</div></div>
            </div><div><Category value={row.category}/></div>{row.description && <p style={{ ...MUTED, ...WRAP, margin: 0, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>{row.description}</p>}
            <span style={MUTED}>{dateLabel(row.created_at)}</span>{controls(row)}</article>)}
          </div>}
        <Pagination page={actualPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/>
      </>}
    </section>
    {dialog && <Modal isOpen title={dialog.type === "upload" ? "Upload employee document" : dialog.type === "delete" ? "Delete document permanently" : "Document details"} size={dialog.type === "details" ? "lg" : "md"} onClose={close}
      footer={<><Btn disabled={busy} onClick={close}>{dialog.type === "details" ? "Close" : "Cancel"}</Btn>{dialog.type === "details" ? <Btn primary disabled={Boolean(downloading)} onClick={() => download(dialog.row)}>{downloading ? "Downloading…" : "Download"}</Btn> : <button type="submit" className={"btn btn-" + (dialog.type === "delete" ? "danger" : "primary")} form="document-form" disabled={busy}>{busy ? "Processing…" : dialog.type === "delete" ? "Delete permanently" : "Upload"}</button>}</>}>
      <ErrorMessage message={formError}/>
      {dialog.type === "details" ? <div style={{ display: "grid", gap: 12 }}><div style={PANEL}><h3 style={WRAP}>{filename(dialog.row)}</h3><Category value={dialog.row.category}/><p style={MUTED}>{fileSize(dialog.row.file_size)} · {dateLabel(dialog.row.created_at)}</p><p style={{ ...WRAP, whiteSpace: "pre-wrap" }}>{dialog.row.description || "No description"}</p></div><PrivatePreview key={getRecordId(dialog.row)} row={dialog.row}/></div> :
        <form id="document-form" className="form-grid" onSubmit={submit}><fieldset disabled={busy} style={{ gridColumn: "1 / -1", border: 0, margin: 0, padding: 0, minWidth: 0 }}><div className="form-grid">
          {dialog.type === "upload" ? <>
            <div className="full-width" style={PANEL}><strong>Employee: {employeeName(selected, dialog.employeeId)}</strong></div>
            <div className="full-width" style={{ ...PANEL, borderStyle: "dashed", borderColor: dragging ? "var(--accent)" : "var(--border)", textAlign: "center" }}
              onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) { if (e.dataTransfer.files.length !== 1) { setFormError("Choose one document at a time."); return; } pick(e.dataTransfer.files[0]); } }}>
              <input ref={fileInput} type="file" aria-label="Choose document" accept=".pdf,.jpg,.jpeg,.png,.docx" style={{ display: "none" }} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }}/>
              <p style={WRAP}>{form.file ? form.file.name + " · " + fileSize(form.file.size) : "Drag and drop a document here"}</p>
              <Btn onClick={() => fileInput.current?.click()}>{form.file ? "Choose another file" : "Browse files"}</Btn>
              {form.file && <Btn onClick={() => setForm({ ...form, file: null })}>Remove</Btn>}
              <p style={MUTED}>PDF, JPG, JPEG, PNG, DOCX · Maximum 5 MB</p>
            </div>
            <label className="form-field full-width"><span>Category *</span><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((value) => <option key={value} value={value}>{categoryLabel(value)}</option>)}</select></label>
            <label className="form-field full-width"><span>Description</span><textarea rows={3} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/></label>
          </> : <><div className="full-width" style={PANEL}><strong style={WRAP}>{filename(dialog.row)}</strong><p style={{ color: "var(--red)" }}>This deletes the file and its metadata from private storage. This action cannot be undone in the current portal.</p></div><label className="full-width"><input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}/> I confirm permanent deletion.</label></>}
        </div></fieldset></form>}
    </Modal>}
  </div>;
}

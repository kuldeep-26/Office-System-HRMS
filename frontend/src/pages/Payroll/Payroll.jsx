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
const MAX_ROWS = 5000;
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12 };
const PANEL = { padding: 16, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface-alt)", minWidth: 0 };
const MUTED = { color: "var(--text-muted)", fontSize: 12 };
const EMPTY = { runs: [], structures: [], employees: [] };

function readUser() {
  try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); } catch { return null; }
}
function today() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}
function monthPeriod(month) {
  const [year, m] = month.split("-").map(Number);
  return { period_start: month + "-01", period_end: month + "-" + String(new Date(Date.UTC(year, m, 0)).getUTCDate()).padStart(2, "0") };
}
function dateLabel(value) {
  if (!value) return "—";
  const day = String(value).slice(0, 10);
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : day;
}
function periodLabel(run) { return (run.public_code ? run.public_code + " · " : "") + dateLabel(run.period_start) + " – " + dateLabel(run.period_end); }
function nameOf(employee, fallback) {
  return [employee?.full_name, employee?.employee_code].filter(Boolean).join(" · ") || fallback || "Unknown employee";
}
function cents(value) {
  if (value === null || value === undefined || !/^-?\d+(?:\.\d{1,2})?$/.test(String(value))) return null;
  const str = String(value);
  const [whole, fraction = ""] = str.replace(/^-/, "").split(".");
  return (str.startsWith("-") ? -1n : 1n) * (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")));
}
function decimal(value) {
  if (value === null) return "—";
  const abs = value < 0n ? -value : value;
  return (value < 0n ? "-" : "") + (abs / 100n).toString() + "." + String(abs % 100n).padStart(2, "0");
}
function money(value, currency) {
  const amount = typeof value === "bigint" ? value : cents(value);
  if (amount === null || !currency) return "—";
  const abs = amount < 0n ? -amount : amount;
  return currency + " " + (amount < 0n ? "-" : "") + (abs / 100n).toLocaleString("en-IN") + "." + String(abs % 100n).padStart(2, "0");
}
function sumAmounts(values) {
  const converted = values.map(cents);
  return converted.some((value) => value === null) ? null : converted.reduce((sum, value) => sum + value, 0n);
}
function deductions(result) {
  if (!Array.isArray(result.deductions)) return null;
  return sumAmounts([...result.deductions.map((item) => item.amount), result.unpaid_leave_deduction]);
}
function totalsByCurrency(results) {
  const groups = new Map();
  for (const row of results) {
    const key = row.currency || "Unknown currency";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups].map(([currency, rows]) => ({
    currency, count: rows.length, gross: sumAmounts(rows.map((row) => row.gross_pay)),
    net: sumAmounts(rows.map((row) => row.net_pay)),
    deductions: rows.some((row) => deductions(row) === null) ? null : rows.reduce((sum, row) => sum + deductions(row), 0n),
  }));
}
function resultsOf(run) { return Array.isArray(run?.employee_results) ? run.employee_results : []; }
function nextStatuses(run) {
  if (run.status === "draft" && resultsOf(run).length) return ["pending_approval"];
  if (run.status === "pending_approval") return ["approved", "rejected"];
  return [];
}
function csvCell(value) {
  let str = String(value ?? "");
  if (/^\s*[=+\-@]/.test(str) || /^[\t\r\n]/.test(str)) str = "'" + str;
  return '"' + str.replaceAll('"', '""') + '"';
}
function downloadCsv(run, rows, employees) {
  const data = [["Period start", "Period end", "Payroll status", "Employee ID", "Employee code", "Employee name", "Currency", "Gross pay", "Unpaid leave days", "Unpaid leave deduction", "Total deductions", "Net pay"],
    ...rows.map((row) => [run.period_start, run.period_end, run.status, row.employee_id, employees.get(row.employee_id)?.employee_code, employees.get(row.employee_id)?.full_name, row.currency, row.gross_pay, row.unpaid_leave_days, row.unpaid_leave_deduction, decimal(deductions(row)), row.net_pay])];
  const url = URL.createObjectURL(new Blob(["\uFEFF", data.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = "payroll-" + run.period_start + "-" + run.status + ".csv";
  document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function readAll(path, signal) {
  const rows = new Map();
  for (let skip = 0; skip <= MAX_ROWS; skip += 100) {
    const page = await apiRequest(path + buildQueryString({ skip, limit: 100 }), { signal });
    if (!Array.isArray(page)) throw new Error("Unexpected list response.");
    if (skip + page.length > MAX_ROWS) throw new Error("More than 5,000 records. Server-side reporting is needed.");
    for (const record of page) {
      const id = getRecordId(record);
      if (!id) throw new Error("A record returned by the server has no ID.");
      rows.set(id, record);
    }
    if (page.length < 100) return [...rows.values()];
  }
  throw new Error("Unable to retrieve the complete list.");
}
function blankComponent(id, name = "") {
  return { id, name, component_type: "earning", calculation_type: "fixed", amount: "", percentage: "", percentage_of: "", is_taxable: true, is_active: true };
}
function structurePayload(form) {
  if (form.name.trim().length < 2 || !form.employee_id || !/^[A-Z]{3}$/.test(form.currency.toUpperCase()) ||
      !form.effective_from || (form.effective_to && form.effective_to < form.effective_from)) {
    throw new Error("Check the structure name, employee, currency and effective dates.");
  }
  const names = new Set(), active = new Set();
  const components = form.components.map((row, index) => {
    const name = row.name.trim();
    if (!name || name.length > 100 || names.has(name.toLowerCase())) throw new Error("Component " + (index + 1) + ": enter a unique name.");
    names.add(name.toLowerCase());
    const item = { name, component_type: row.component_type, calculation_type: row.calculation_type, is_taxable: row.is_taxable, is_active: row.is_active };
    const fixed = row.calculation_type === "fixed";
    const val = fixed ? row.amount : row.percentage;
    if (!/^\d+(?:\.\d{1,2})?$/.test(val) || Number(val) > (fixed ? 9999999999.99 : 100)) {
      throw new Error(name + ": enter a valid nonnegative amount or percentage with up to two decimals.");
    }
    if (fixed) item.amount = val;
    else {
      const base = row.percentage_of.trim();
      if (!active.has(base)) throw new Error(name + ": select an earlier active component as the percentage base.");
      item.percentage = val; item.percentage_of = base;
    }
    if (row.is_active) active.add(name);
    return item;
  });
  if (!components.some((row) => row.component_type === "earning" && row.is_active)) throw new Error("Add at least one active earning.");
  return { name: form.name.trim(), description: form.description.trim() || null, employee_id: form.employee_id, currency: form.currency.toUpperCase(), effective_from: form.effective_from, effective_to: form.effective_to || null, components };
}

function Field({ label, children, wide = false }) {
  return <label className={"form-field" + (wide ? " full-width" : "")}><span>{label}</span>{children}</label>;
}
function Tile({ label, value, tone = "text" }) {
  return <div style={PANEL}><div style={MUTED}>{label}</div><strong style={{ fontSize: 24, display: "block", marginTop: 8, overflowWrap: "anywhere", color: "var(--" + tone + ")" }}>{value}</strong></div>;
}
function Totals({ results }) {
  return results.length ? <div style={{ display: "grid", gap: 12 }}>{totalsByCurrency(results).map((group) => <div key={group.currency} style={{ ...GRID, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 145px), 1fr))" }}>
    <Tile label={group.currency + " · employee results"} value={group.count} tone="blue"/>
    <Tile label="Gross pay" value={money(group.gross, group.currency)}/>
    <Tile label="Total deductions incl. unpaid leave" value={money(group.deductions, group.currency)} tone="amber"/>
    <Tile label="Net pay" value={money(group.net, group.currency)} tone="green"/>
  </div>)}</div> : <p style={MUTED}>No calculated employee results yet.</p>;
}
function printSlip(run, result, employee) {
  const win = window.open("", "_blank");
  if (!win) throw new Error("Allow pop-ups to print the payslip.");
  win.opener = null;
  const doc = win.document;
  doc.title = "Payslip " + run.period_start;
  const style = doc.createElement("style");
  style.textContent = "body{font:15px system-ui,sans-serif;padding:40px;color:#172033;max-width:800px;margin:auto}h1{font-size:28px}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{text-align:left;padding:10px;border-bottom:1px solid #ccc}td:last-child,th:last-child{text-align:right}@media print{button{display:none}body{padding:0}}";
  doc.head.appendChild(style);
  const add = (tag, text, parent = doc.body) => { const el = doc.createElement(tag); el.textContent = text; parent.appendChild(el); return el; };
  add("h1", "Employee payslip"); add("p", employee); add("p", periodLabel(run)); add("p", "Approved payroll · " + result.currency);
  const table = doc.createElement("table"); doc.body.appendChild(table);
  const row = (label, value, tag = "td") => { const tr = doc.createElement("tr"); add(tag, label, tr); add(tag, value, tr); table.appendChild(tr); };
  row("Component", "Amount", "th");
  for (const item of result.earnings || []) row(item.name, money(item.amount, result.currency));
  row("Gross pay", money(result.gross_pay, result.currency));
  for (const item of result.deductions || []) row(item.name, money(item.amount, result.currency));
  row("Unpaid leave (" + (result.unpaid_leave_days ?? "—") + " days)", money(result.unpaid_leave_deduction, result.currency));
  row("Net pay", money(result.net_pay, result.currency), "th");
  add("p", "Generated from approved HRMS payroll results. Approval does not confirm bank payment.");
  const button = add("button", "Print / Save as PDF"); button.addEventListener("click", () => win.print()); win.focus();
}
function Slip({ run, result, employee }) {
  const [printError, setPrintError] = useState("");
  const lines = (items) => (items || []).map((item, index) => <div key={index} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border)" }}><span>{item.name}</span><strong>{money(item.amount, result.currency)}</strong></div>);
  return <div style={{ display: "grid", gap: 16 }}>
    <div style={PANEL}><StatusBadge status={run.status}/><h3 style={{ margin: "10px 0 4px" }}>{employee}</h3><p style={MUTED}>{periodLabel(run)} · {result.currency}</p></div>
    <Totals results={[result]}/>
    <div style={GRID}><section style={PANEL}><h3>Earnings</h3>{lines(result.earnings)}</section><section style={PANEL}><h3>Deductions</h3>{lines(result.deductions)}<p>Unpaid leave: {result.unpaid_leave_days ?? "—"} days</p><strong>{money(result.unpaid_leave_deduction, result.currency)}</strong></section></div>
    <ErrorMessage message={printError}/>
    {run.status === "approved" && <button type="button" className="btn btn-primary" onClick={() => { try { printSlip(run, result, employee); } catch (error) { setPrintError(error.message); } }}>Print / Save payslip as PDF</button>}
  </div>;
}
function StructureFields({ form, setForm, employees, busy, addComponent }) {
  const change = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const update = (id, key, value) => setForm((prev) => ({ ...prev, components: prev.components.map((row) => row.id === id ? { ...row, [key]: value } : row) }));
  const move = (index, direction) => setForm((prev) => {
    const components = [...prev.components]; [components[index], components[index + direction]] = [components[index + direction], components[index]];
    return { ...prev, components };
  });
  return <>
    <Field label="Structure name *"><input required minLength={2} maxLength={100} value={form.name} onChange={(e) => change("name", e.target.value)}/></Field>
    <Field label="Employee *"><select required value={form.employee_id} onChange={(e) => change("employee_id", e.target.value)}><option value="">Select active employee</option>{employees.filter((row) => row.status === "active").map((row) => <option key={getRecordId(row)} value={getRecordId(row)}>{nameOf(row, getRecordId(row))}</option>)}</select></Field>
    <Field label="Currency *"><input required value={form.currency} pattern="[A-Za-z]{3}" maxLength={3} onChange={(e) => change("currency", e.target.value.toUpperCase())}/></Field>
    <Field label="Effective from *"><input type="date" required value={form.effective_from} onChange={(e) => change("effective_from", e.target.value)}/></Field>
    <Field label="Effective to (optional)"><input type="date" min={form.effective_from} value={form.effective_to} onChange={(e) => change("effective_to", e.target.value)}/></Field>
    <Field label="Description"><textarea rows={2} maxLength={500} value={form.description} onChange={(e) => change("description", e.target.value)}/></Field>
    <div className="full-width" style={{ display: "grid", gap: 12 }}>
      <div className="toolbar"><h3>Salary components</h3><button type="button" className="btn btn-secondary btn-sm" onClick={addComponent}>+ Add component</button></div>
      <p style={MUTED}>Percentage components must reference an earlier active component. Add earnings, allowances and deductions in calculation order. The server computes final payroll.</p>
      {form.components.map((row, index) => {
        const bases = form.components.slice(0, index).filter((item) => item.is_active && item.name.trim());
        const changeRow = (key, event) => update(row.id, key, event.target.value);
        return <section key={row.id} style={PANEL}>
          <div className="toolbar" style={{ marginBottom: 12 }}><strong>Component {index + 1}</strong><div className="table-actions">
            <button type="button" className="btn btn-secondary btn-sm" aria-label="Move component up" disabled={index === 0 || busy} onClick={() => move(index, -1)}>↑</button>
            <button type="button" className="btn btn-secondary btn-sm" aria-label="Move component down" disabled={index === form.components.length - 1 || busy} onClick={() => move(index, 1)}>↓</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={form.components.length === 1 || busy} onClick={() => setForm((prev) => ({ ...prev, components: prev.components.filter((item) => item.id !== row.id) }))}>Remove</button>
          </div></div>
          <div className="form-grid">
            <Field label="Component name *"><input required maxLength={100} value={row.name} onChange={(e) => changeRow("name", e)}/></Field>
            <Field label="Type"><select value={row.component_type} onChange={(e) => changeRow("component_type", e)}><option value="earning">Earning</option><option value="deduction">Deduction</option></select></Field>
            <Field label="Calculation"><select value={row.calculation_type} onChange={(e) => changeRow("calculation_type", e)}><option value="fixed">Fixed amount</option><option value="percentage">Percentage</option></select></Field>
            {row.calculation_type === "fixed" ? <Field label="Amount *"><input type="number" min="0" max="9999999999.99" step="0.01" required value={row.amount} onChange={(e) => changeRow("amount", e)}/></Field> : <>
              <Field label="Percentage *"><input type="number" min="0" max="100" step="0.01" required value={row.percentage} onChange={(e) => changeRow("percentage", e)}/></Field>
              <Field label="Percentage of *"><select required value={row.percentage_of} onChange={(e) => changeRow("percentage_of", e)}><option value="">Select earlier component</option>{row.percentage_of && !bases.some((item) => item.name.trim() === row.percentage_of) && <option value={row.percentage_of}>Invalid reference: {row.percentage_of}</option>}{bases.map((item) => <option key={item.id} value={item.name.trim()}>{item.name.trim()}</option>)}</select></Field>
            </>}
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}><label><input type="checkbox" checked={row.is_taxable} onChange={(e) => update(row.id, "is_taxable", e.target.checked)}/> Taxable</label><label><input type="checkbox" checked={row.is_active} onChange={(e) => update(row.id, "is_active", e.target.checked)}/> Active</label></div>
          </div>
        </section>;
      })}
    </div>
  </>;
}

export default function Payroll({ onNotify }) {
  const [user] = useState(readUser);
  const canManage = Array.isArray(user?.role_names) && user.role_names.includes("org_admin");
  const [tab, setTab] = useState("runs");
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [month, setMonth] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [detailSearch, setDetailSearch] = useState("");
  const [detailPage, setDetailPage] = useState(1);
  const lock = useRef(false);
  const componentId = useRef(0);

  useEffect(() => {
    if (!canManage) return;
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.allSettled([readAll("/payroll/", signal), readAll("/salary-structures/", signal), readAll("/employees/", signal)]).then((responses) => {
      if (signal.aborted) return;
      const data = { ...EMPTY }, errors = {};
      ["runs", "structures", "employees"].forEach((key, i) => {
        if (responses[i].status === "fulfilled") data[key] = responses[i].value;
        else errors[key] = responses[i].reason?.message || "Unable to load records.";
      });
      setSnapshot({ version, data, errors });
    });
    return () => controller.abort();
  }, [canManage, version]);

  const loading = !snapshot || snapshot.version !== version;
  const data = loading ? EMPTY : snapshot.data;
  const errors = loading ? {} : snapshot.errors;
  const employees = new Map(data.employees.map((row) => [getRecordId(row), row]));
  const employeeName = (id) => nameOf(employees.get(id), id);
  const refresh = () => setVersion((prev) => prev + 1);
  const clearFilters = () => { setSearch(""); setStatus("all"); setMonth(""); setPage(1); };
  const switchTab = (value) => { setTab(value); clearFilters(); };
  const close = () => { if (!lock.current) { setDialog(null); setFormError(""); } };
  const start = (kind, row = null, next = "") => {
    setFormError(""); setDetailSearch(""); setDetailPage(1);
    if (kind === "create") setForm({ ...monthPeriod(today().slice(0, 7)), overlapConfirmed: false });
    else if (kind === "structure") setForm({ name: "", description: "", employee_id: "", currency: "INR", effective_from: today(), effective_to: "", components: [blankComponent(++componentId.current, "Basic Salary")] });
    else if (kind === "status") setForm({ status: next, remarks: "", confirmed: false });
    else setForm({});
    setDialog({ kind, row });
  };
  async function perform(operation, success, nextDialog = null, reload = false) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setFormError("");
    try {
      const value = await operation();
      setDialog(typeof nextDialog === "function" ? nextDialog(value) : nextDialog);
      if (reload) refresh();
      if (success) onNotify?.(success, "success");
    } catch (error) {
      setFormError(error.message || "Unable to complete this action.");
    } finally { lock.current = false; setBusy(false); }
  }
  function view(kind, row) {
    start("loading", row);
    const path = kind === "structureDetails" ? "/salary-structures/" + getRecordId(row) : "/payroll/" + getRecordId(row) + (kind === "mySlip" ? "/my-payslip" : "");
    void perform(() => apiRequest(path), "", (value) => kind === "mySlip"
      ? { kind: "slip", row, result: value } : { kind, row: value });
  }
  function openRun(row) { view("details", row); }
  const overlap = dialog?.kind === "create" && data.runs.some((run) => run.period_start <= form.period_end && run.period_end >= form.period_start && run.status !== "rejected");
  const duplicate = dialog?.kind === "create" && data.runs.some((run) => run.period_start === form.period_start && run.period_end === form.period_end);
  function submit(event) {
    event.preventDefault();
    if (!dialog || lock.current) return;
    const id = getRecordId(dialog.row);
    try {
      if (dialog.kind === "create") {
        if (!form.period_start || !form.period_end || form.period_end < form.period_start) throw new Error("Choose a valid payroll period.");
        if (duplicate) throw new Error("A payroll run already exists for this exact period.");
        if (overlap && !form.overlapConfirmed) throw new Error("Confirm the overlapping payroll period before continuing.");
        return perform(() => apiRequest("/payroll/", { method: "POST", body: { period_start: form.period_start, period_end: form.period_end } }), "Payroll run created.", null, true);
      }
      if (dialog.kind === "structure") {
        const payload = structurePayload(form);
        if (data.structures.some((row) => row.status === "active" && row.employee_id === payload.employee_id && row.effective_from === payload.effective_from)) {
          throw new Error("An active structure already has this employee and effective start date. Use a different effective date to avoid an ambiguous salary calculation.");
        }
        return perform(() => apiRequest("/salary-structures/", { method: "POST", body: payload }), "Salary structure created.", null, true);
      }
      if (dialog.kind === "calculate") return perform(() => apiRequest("/payroll/" + id + "/calculate", { method: "POST" }), "Payroll calculated.", (row) => ({ kind: "details", row }), true);
      if (dialog.kind === "status") {
        if (!nextStatuses(dialog.row).includes(form.status)) throw new Error("This status transition is not available.");
        if (!form.confirmed) throw new Error("Confirm that you reviewed the payroll results.");
        return perform(() => apiRequest("/payroll/" + id + "/status", { method: "PATCH", body: { status: form.status, remarks: form.remarks.trim() || null } }), "Payroll status updated.", (row) => ({ kind: "details", row }), true);
      }
    } catch (error) { setFormError(error.message); }
  }
  // Client-side filters are intentionally independent of server reloads.
  const q = search.trim().toLowerCase();
  const activeRows = tab === "structures" ? data.structures : data.runs;
  const filtered = activeRows.filter((row) => {
    if (tab === "structures") return (status === "all" || row.status === status) && [row.name, employeeName(row.employee_id), row.currency, row.description].some((value) => String(value || "").toLowerCase().includes(q));
    if ((tab === "reports" || tab === "my") && row.status !== "approved") return false;
    if (status !== "all" && row.status !== status) return false;
    if (month) { const bounds = monthPeriod(month); if (row.period_start > bounds.period_end || row.period_end < bounds.period_start) return false; }
    return [row.public_code, row.period_start, row.period_end, row.status, getRecordId(row)].some((value) => String(value || "").toLowerCase().includes(q));
  });
  const actualPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = filtered.slice((actualPage - 1) * PAGE_SIZE, actualPage * PAGE_SIZE);
  const button = (text, handler, primary = false, disabled = false) => <button type="button" className={"btn btn-" + (primary ? "primary" : "secondary") + " btn-sm"} disabled={busy || disabled} onClick={handler}>{text}</button>;
  const runColumns = [
    { key: "period", label: "Payroll period", render: (row) => <strong>{periodLabel(row)}</strong> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
    ...(tab === "my" ? [] : [
      { key: "employees", label: "Calculated employees", render: (row) => resultsOf(row).length || "—" },
      { key: "net", label: "Net pay", render: (row) => resultsOf(row).length ? totalsByCurrency(resultsOf(row)).map((group) => <div key={group.currency}>{money(group.net, group.currency)}</div>) : "—" },
    ]),
    { key: "actions", label: "Actions", render: (row) => <div className="table-actions">
      {tab === "my" ? button("My payslip", () => view("mySlip", row), true) : <>
        {button("View details", () => openRun(row))}
        {row.status === "draft" && tab === "runs" && button(resultsOf(row).length ? "Recalculate" : "Calculate", () => start("calculate", row), true)}
        {tab === "runs" && nextStatuses(row).length > 0 && button(row.status === "draft" ? "Submit for approval" : "Review", () => start("status", row, nextStatuses(row)[0]), row.status !== "draft")}
      </>}
    </div> },
  ];
  const structureColumns = [
    { key: "name", label: "Structure", render: (row) => <strong>{row.name}</strong> },
    { key: "employee_id", label: "Assignment", render: (row) => row.employee_id ? employeeName(row.employee_id) : "Grade: " + (row.grade_id || "—") },
    { key: "currency", label: "Currency" },
    { key: "effective_from", label: "Effective dates", render: (row) => dateLabel(row.effective_from) + " – " + (row.effective_to ? dateLabel(row.effective_to) : "Open-ended") },
    { key: "components", label: "Components", render: (row) => row.components?.length ?? "—" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status}/> },
    { key: "actions", label: "Actions", render: (row) => button("View structure", () => view("structureDetails", row)) },
  ];
  const missingStructures = dialog?.kind === "calculate" && !loading && !errors.employees && !errors.structures
    ? data.employees.filter((employee) => employee.status === "active" && !data.structures.some((row) =>
      row.status === "active" && row.employee_id === getRecordId(employee) &&
      row.effective_from <= dialog.row.period_start && (!row.effective_to || row.effective_to >= dialog.row.period_start)))
    : [];
  const detailRows = dialog?.kind === "details" ? resultsOf(dialog.row).filter((row) => [employeeName(row.employee_id), row.employee_id, row.currency].some((value) => String(value || "").toLowerCase().includes(detailSearch.toLowerCase()))) : [];
  const actualDetailPage = Math.min(detailPage, Math.max(1, Math.ceil(detailRows.length / PAGE_SIZE)));
  const resultColumns = [
    { key: "employee", label: "Employee", render: (row) => employeeName(row.employee_id) },
    { key: "gross", label: "Gross", render: (row) => money(row.gross_pay, row.currency) },
    { key: "unpaid_leave_days", label: "Unpaid days" },
    { key: "deductions", label: "Deductions (total)", render: (row) => money(deductions(row), row.currency) },
    { key: "net", label: "Net pay", render: (row) => <strong style={{ color: cents(row.net_pay) < 0n ? "var(--red)" : "var(--green)" }}>{money(row.net_pay, row.currency)}</strong> },
    { key: "actions", label: "Actions", render: (row) => button(dialog.row.status === "approved" ? "Payslip" : "Breakdown", () => setDialog({ kind: "slip", row: dialog.row, result: row, back: true })) },
  ];
  if (!canManage) return <div className="page-section"><div className="page-header"><div><h1>Payroll</h1><p className="page-subtitle">Salary and payroll administration</p></div></div><div className="panel-card"><h3>Organization admin access required</h3><p>Contact your organization administrator for payroll or payslip assistance. Your current backend role does not allow listing payroll runs.</p></div></div>;
  const tabs = [["runs", "Payroll runs"], ["structures", "Salary structures"], ["reports", "Approved reports"], ...(user?.employee_id ? [["my", "My payslips"]] : [])];
  const listError = errors[tab === "structures" ? "structures" : "runs"];
  const formDialog = ["create", "structure", "calculate", "status"].includes(dialog?.kind);
  const titles = { create: "New payroll run", structure: "New salary structure", calculate: "Calculate payroll", status: "Review payroll status", loading: "Loading details", details: "Payroll run details", structureDetails: "Salary structure details", slip: dialog?.row?.status === "approved" ? "Employee payslip" : "Salary breakdown" };
  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header"><div><h1>Payroll management</h1><p className="page-subtitle">Salary structures, payroll processing and approved payslips.</p></div><div className="page-actions">
      {button("Refresh", refresh, false, loading)}
      {tab === "runs" && button("+ New payroll run", () => start("create"), true, loading || Boolean(errors.runs))}
      {tab === "structures" && button("+ New salary structure", () => start("structure"), true, loading || Boolean(errors.structures || errors.employees) || !data.employees.some((row) => row.status === "active"))}
    </div></header>
    <div style={GRID}>
      <Tile label="Total payroll runs" value={loading || errors.runs ? "—" : data.runs.length} tone="blue"/>
      <Tile label="Draft runs" value={loading || errors.runs ? "—" : data.runs.filter((row) => row.status === "draft").length}/>
      <Tile label="Awaiting approval" value={loading || errors.runs ? "—" : data.runs.filter((row) => row.status === "pending_approval").length} tone="amber"/>
      <Tile label="Approved runs" value={loading || errors.runs ? "—" : data.runs.filter((row) => row.status === "approved").length} tone="green"/>
    </div>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <div className="tabs-bar" style={{ marginBottom: 18, overflowX: "auto" }}>{tabs.map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} className={"tab-btn " + (tab === key ? "active" : "")} disabled={busy} onClick={() => switchTab(key)}>{label}</button>)}</div>
      <ErrorMessage message={listError} onRetry={refresh}/>
      {errors.employees && <p role="status" style={{ color: "var(--amber)" }}>Employee directory: {errors.employees}. Records may display IDs instead of names.</p>}
      {tab === "reports" && <p style={MUTED}>Select an approved run to review totals, export employee results or print payslips. Approval is not confirmation of salary payment.</p>}
      {tab === "structures" && <p style={MUTED}>Salary structures are employee-specific. Existing structures are read-only with your current backend.</p>}
      {!listError && <>
        <div className="toolbar" style={{ gap: 12, alignItems: "end", marginBottom: 16 }}>
          <SearchBar value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={tab === "structures" ? "Search name or employee" : "Search period or status"}/>
          {tab !== "structures" && <label style={MUTED}>Period month <input className="filter-input" type="month" value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }}/></label>}
          {(tab === "runs" || tab === "structures") && <label style={MUTED}>Status <select className="filter-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="all">All statuses</option>{(tab === "runs" ? ["draft", "pending_approval", "approved", "rejected"] : ["active", "inactive"]).map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>}
          {button("Clear filters", clearFilters)}
        </div>
        <DataTable columns={tab === "structures" ? structureColumns : runColumns} rows={visible} loading={loading} emptyTitle="No matching records" emptyDescription="Create a new record or clear your filters."/>
        <Pagination page={actualPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage}/>
      </>}
    </section>
    {dialog && <Modal isOpen title={titles[dialog.kind]} size={["details", "structure", "structureDetails", "slip"].includes(dialog.kind) ? "lg" : "md"} onClose={close}
      footer={<>{dialog.back && button("Back to run", () => setDialog({ kind: "details", row: dialog.row }))}
        {button(formDialog ? "Cancel" : "Close", close)}
        {formDialog && <button type="submit" form="payroll-form" className="btn btn-primary" disabled={busy}>{busy ? "Processing…" : dialog.kind === "calculate" ? "Calculate payroll" : dialog.kind === "status" ? "Confirm status" : "Create"}</button>}
      </>}>
      <ErrorMessage message={formError}/>
      {dialog.kind === "loading" && busy && <p role="status">Loading payroll details…</p>}
      {formDialog && <form id="payroll-form" className="form-grid" onSubmit={submit}><fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, gridColumn: "1 / -1" }}><div className="form-grid">
        {dialog.kind === "create" && <>
          <Field label="Month preset" wide><input type="month" value={form.period_start.slice(0, 7)} onChange={(e) => { if (e.target.value) setForm({ ...monthPeriod(e.target.value), overlapConfirmed: false }); }}/></Field>
          <Field label="Period start *"><input type="date" required value={form.period_start} onChange={(e) => setForm({ ...form, period_start: e.target.value, overlapConfirmed: false })}/></Field>
          <Field label="Period end *"><input type="date" required min={form.period_start} value={form.period_end} onChange={(e) => setForm({ ...form, period_end: e.target.value, overlapConfirmed: false })}/></Field>
          <p className="full-width" style={MUTED}>Use the period that matches your salary structure. The current backend applies fixed components once per run; it does not automatically prorate salary for irregular periods.</p>
          {duplicate ? <p className="full-width" style={{ color: "var(--red)" }}>This exact payroll period already exists.</p> : overlap && <label className="full-width"><input type="checkbox" checked={form.overlapConfirmed} onChange={(e) => setForm({ ...form, overlapConfirmed: e.target.checked })}/> I understand this overlaps another non-rejected payroll period.</label>}
        </>}
        {dialog.kind === "structure" && <StructureFields form={form} setForm={setForm} employees={data.employees} busy={busy} addComponent={() => { const id = ++componentId.current; setForm((prev) => ({ ...prev, components: [...prev.components, blankComponent(id)] })); }}/>}
        {dialog.kind === "calculate" && <div className="full-width" style={PANEL}><h3>{periodLabel(dialog.row)}</h3><p>Calculate pay for every active employee using their effective salary structure, organization working days, holidays and approved unpaid leave.</p><p style={MUTED}>All active employees need an effective salary structure. Recalculation replaces existing draft results. The server does not transfer salary funds.</p>{missingStructures.length > 0 && <div style={{ color: "var(--amber)", marginTop: 12 }} role="status"><strong>{missingStructures.length} active employee(s) appear to have no effective salary structure:</strong><ul>{missingStructures.slice(0, 8).map((employee) => <li key={getRecordId(employee)}>{employeeName(getRecordId(employee))}</li>)}</ul>{missingStructures.length > 8 && <p>And {missingStructures.length - 8} more.</p>}{button("Go to salary structures", () => { close(); switchTab("structures"); })}</div>}</div>}
        {dialog.kind === "status" && <>
          <div className="full-width" style={PANEL}><h3>{periodLabel(dialog.row)}</h3><StatusBadge status={dialog.row.status}/><Totals results={resultsOf(dialog.row)}/></div>
          <Field label="New status *" wide><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value, confirmed: false })}>{nextStatuses(dialog.row).map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></Field>
          <Field label="Remarks" wide><textarea rows={3} maxLength={500} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })}/></Field>
          <p className="full-width" style={MUTED}>Approved and rejected runs cannot be reopened using the current API.</p>
          {resultsOf(dialog.row).some((row) => cents(row.net_pay) < 0n) && <p className="full-width" style={{ color: "var(--red)" }}>Warning: one or more employees have negative net pay. Review the results before proceeding.</p>}
          <label className="full-width"><input type="checkbox" required checked={form.confirmed} onChange={(e) => setForm({ ...form, confirmed: e.target.checked })}/> I have reviewed the payroll results and confirm this transition.</label>
        </>}
      </div></fieldset></form>}
      {dialog.kind === "details" && <div style={{ display: "grid", gap: 16 }}>
        <div style={PANEL}><h3>{periodLabel(dialog.row)}</h3><StatusBadge status={dialog.row.status}/>{dialog.row.status_remarks && <p style={{ overflowWrap: "anywhere" }}>{dialog.row.status_remarks}</p>}</div>
        <Totals results={resultsOf(dialog.row)}/>
        <div className="toolbar"><SearchBar value={detailSearch} onChange={(value) => { setDetailSearch(value); setDetailPage(1); }} placeholder="Search employee or currency"/>
          {button("Export matching results CSV", () => downloadCsv(dialog.row, detailRows, employees), false, !detailRows.length)}
        </div>
        <DataTable columns={resultColumns} rows={detailRows.slice((actualDetailPage - 1) * PAGE_SIZE, actualDetailPage * PAGE_SIZE)} rowKey={(row) => row.employee_id} emptyTitle="No matching employee results"/>
        <Pagination page={actualDetailPage} pageSize={PAGE_SIZE} total={detailRows.length} onPageChange={setDetailPage}/>
        <div className="table-actions">
          {dialog.row.status === "draft" && button("Calculate payroll", () => start("calculate", dialog.row), true)}
          {nextStatuses(dialog.row).length > 0 && button(dialog.row.status === "draft" ? "Submit for approval" : "Review status", () => start("status", dialog.row, nextStatuses(dialog.row)[0]), true)}
        </div>
      </div>}
      {dialog.kind === "structureDetails" && <div style={{ display: "grid", gap: 12 }}><div style={PANEL}><h3>{dialog.row.name}</h3><p>{dialog.row.employee_id ? employeeName(dialog.row.employee_id) : "Grade: " + dialog.row.grade_id} · {dialog.row.currency}</p><p>{dateLabel(dialog.row.effective_from)} – {dialog.row.effective_to ? dateLabel(dialog.row.effective_to) : "Open-ended"}</p><StatusBadge status={dialog.row.status}/><p style={{ overflowWrap: "anywhere" }}>{dialog.row.description}</p></div>
        <DataTable rows={dialog.row.components || []} rowKey={(row) => row.name} columns={[
          { key: "name", label: "Component" }, { key: "component_type", label: "Type" },
          { key: "calculation", label: "Calculation", render: (row) => row.calculation_type === "fixed" ? money(row.amount, dialog.row.currency) : row.percentage + "% of " + row.percentage_of },
          { key: "is_taxable", label: "Taxable", render: (row) => row.is_taxable ? "Yes" : "No" },
          { key: "active", label: "Status", render: (row) => <StatusBadge status={row.is_active === false ? "inactive" : "active"}/> },
        ]}/>
      </div>}
      {dialog.kind === "slip" && <Slip run={dialog.row} result={dialog.result} employee={employeeName(dialog.result.employee_id)}/>}
    </Modal>}
  </div>;
}

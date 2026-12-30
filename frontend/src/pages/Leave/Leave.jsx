import { useEffect, useRef, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { apiRequest, buildQueryString } from "../../services/api";
import { getRecordId } from "../../utils/formatters";

const PAGE_SIZE = 10;
const API_LIMIT = 100;
const MAX_ROWS = 5000;
const EMPTY = { rows: [], employees: [], types: [], holidays: [] };
const STATUS_OPTIONS = [
  ["all", "All statuses"], ["pending", "Pending"], ["approved", "Approved"],
  ["rejected", "Rejected"], ["cancelled", "Cancelled"],
];
const ACTIVE_OPTIONS = [["all", "All statuses"], ["active", "Active"], ["inactive", "Inactive"]];
const GRID = { display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))" };
const LABEL = { display: "grid", gap: 6, flex: "1 1 140px", minWidth: 0, fontSize: 12, color: "var(--text-muted)" };
const INPUT = { width: "100%", minWidth: 0 };
const WRAP = { overflowWrap: "anywhere", whiteSpace: "pre-wrap" };

function readUser() {
  try { return JSON.parse(sessionStorage.getItem("auth_user") || "null"); }
  catch { return null; }
}

function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

function dateOnly(value) {
  return value ? String(value).slice(0, 10) : "";
}

function dateLabel(value) {
  const day = dateOnly(value);
  if (!day) return "—";
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }) : day;
}

function numberLabel(value) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—";
}

function employeeLabel(employee, fallback = "Unknown employee") {
  const name = employee?.full_name?.trim();
  const code = employee?.employee_code;
  return name && code ? `${name} (${code})` : name || code || fallback;
}

function typeLabel(type, fallback = "Unknown leave type") {
  return type?.leave_name || type?.leave_code || fallback;
}

function overlap(row, start, end) {
  return Boolean(row.start_date && row.end_date && dateOnly(row.start_date) <= end && dateOnly(row.end_date) >= start);
}

function monthBounds(month) {
  const [year, number] = month.split("-").map(Number);
  return { start: month + "-01", end: month + "-" + String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0") };
}

function policyPayload(form, edit) {
  const annual = Number(form.annual_entitlement);
  const max = Number(form.max_balance);
  const carry = form.carry_forward_enabled ? Number(form.carry_forward_limit) : 0;
  const service = Number(form.minimum_service_days);
  if (![annual, max, carry, service].every(Number.isFinite) ||
      annual < 0 || annual > 365 || max < annual || max > 365 ||
      carry < 0 || carry > max || (form.carry_forward_enabled && carry <= 0) ||
      !Number.isInteger(service) || service < 0 || service > 3650) {
    throw new Error("Check annual entitlement, maximum balance, carry-forward limit and service days.");
  }
  if (!form.effective_from || (form.effective_to && form.effective_to < form.effective_from)) {
    throw new Error("Effective end date cannot be earlier than the start date.");
  }
  const payload = {
    annual_entitlement: annual, accrual_frequency: form.accrual_frequency,
    carry_forward_enabled: Boolean(form.carry_forward_enabled),
    carry_forward_limit: carry, max_balance: max, minimum_service_days: service,
    effective_from: form.effective_from, effective_to: form.effective_to || null,
  };
  if (!edit) payload.leave_type_id = form.leave_type_id;
  return payload;
}

async function readAll(path, signal, query = {}) {
  const rows = new Map();
  for (let skip = 0; skip <= MAX_ROWS; skip += API_LIMIT) {
    const page = await apiRequest(path + buildQueryString({ ...query, skip, limit: API_LIMIT }), { signal });
    if (!Array.isArray(page)) throw new Error("Unexpected API response.");
    if (skip + page.length > MAX_ROWS) throw new Error("More than 5,000 records. Server-side reporting is required.");
    for (const row of page) {
      const id = getRecordId(row);
      if (!id) throw new Error("A returned record is missing its ID.");
      rows.set(id, row);
    }
    if (page.length < API_LIMIT) return [...rows.values()];
  }
  throw new Error("The complete list could not be retrieved.");
}

async function getBalances(path, year, signal) {
  const result = await apiRequest(path + buildQueryString({ year }), { signal });
  if (!Array.isArray(result)) throw new Error("Unexpected leave balance response.");
  return result;
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function exportRequests(rows, employees, types, suffix) {
  // Do not include confidential leave reasons or review comments in general CSV exports.
  const csv = [
    ["Employee", "Employee code", "Employee ID", "Leave type", "Start date", "End date", "Days (server)", "Status"],
    ...rows.map((row) => [
      employees.get(row.employee_id)?.full_name || "",
      employees.get(row.employee_id)?.employee_code || "", row.employee_id,
      typeLabel(types.get(row.leave_type_id), row.leave_type_id),
      dateOnly(row.start_date), dateOnly(row.end_date), row.total_days, row.status,
    ]),
  ].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.download = `leave-report-${suffix}.csv`;
  link.href = url; document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SelectFilter({ label, value, options, onChange, disabled }) {
  return <label style={LABEL}>{label}
    <select className="filter-select" style={INPUT} value={value} disabled={disabled}
      onChange={(event) => onChange(event.target.value)}>
      {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>;
}

function Stat({ label, value, tone = "text" }) {
  return <article style={{ background: "var(--surface-alt)", border: "1px solid var(--border)", borderRadius: 12, padding: 17, minWidth: 0 }}>
    <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>{label}</div>
    <strong style={{ color: `var(--${tone}, var(--text))`, fontSize: 26, overflowWrap: "anywhere" }}>{value}</strong>
  </article>;
}

function Field({ definition, form, change, disabled }) {
  const { key, label, type = "text", required = false, options, wide, ...attributes } = definition;
  const name = "leave-form-" + key;
  const value = form[key] ?? "";
  return <div className={`form-field ${wide ? "full-width" : ""}`}>
    {type === "checkbox" ? <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 38 }}>
      <input type="checkbox" style={{ width: "auto" }} checked={Boolean(value)} disabled={disabled}
        onChange={(event) => change(key, event.target.checked)} />{label}
    </label> : <>
      <label htmlFor={name}>{label}{required ? " *" : ""}</label>
      {options ? <select id={name} required={required} disabled={disabled || attributes.disabled} value={value}
        onChange={(event) => change(key, event.target.value)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select> : type === "textarea" ? <textarea id={name} value={value} required={required} disabled={disabled}
        rows={3} {...attributes} onChange={(event) => change(key, event.target.value)} />
      : <input id={name} type={type} value={value} required={required} disabled={disabled}
        {...attributes} onChange={(event) => change(key, event.target.value)} />}
    </>}
  </div>;
}

function LeaveCalendar({ month, requests, holidays, selected, onSelect }) {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const days = Array.from({ length: count }, (_, index) => {
    const date = month + "-" + String(index + 1).padStart(2, "0");
    const matching = requests.filter((row) => overlap(row, date, date));
    const approved = matching.filter((row) => row.status === "approved").length;
    const pending = matching.filter((row) => row.status === "pending").length;
    const holidayNames = holidays.filter((row) => row.status === "active" && dateOnly(row.holiday_date) === date).map((row) => row.name);
    return { date, day: index + 1, approved, pending, holidayNames };
  });
  return <section style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16, minWidth: 0 }}>
    <div className="toolbar" style={{ marginBottom: 12 }}>
      <div><h3 style={{ margin: 0 }}>{first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
        <p className="page-subtitle">Select a date to view overlapping leave requests.</p></div>
      {selected && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSelect("")}>Clear day</button>}
    </div>
    <div style={{ overflowX: "auto", padding: 3 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(60px, 1fr))", gap: 6 }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <div key={day} style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>{day}</div>)}
        {Array.from({ length: offset }, (_, index) => <div key={`blank-${index}`} />)}
        {days.map((item) => {
          const tone = item.pending ? "amber" : item.approved ? "green" : item.holidayNames.length ? "blue" : "none";
          return <button type="button" key={item.date} aria-pressed={selected === item.date}
            aria-label={`${item.date}: ${item.approved} approved, ${item.pending} pending, ${item.holidayNames.join(", ")}`}
            onClick={() => onSelect(selected === item.date ? "" : item.date)}
            style={{
              display: "grid", alignContent: "space-between", gap: 6, minHeight: 78,
              border: selected === item.date ? "2px solid var(--accent)" : "1px solid var(--border)",
              borderRadius: 8, padding: 7, textAlign: "left", cursor: "pointer",
              background: tone === "none" ? "var(--surface-alt)" : `var(--${tone}-bg)`,
              color: tone === "none" ? "var(--text-muted)" : `var(--${tone})`,
            }}>
            <strong>{item.day}</strong>
            <div style={{ fontSize: 10, overflowWrap: "anywhere" }}>
              {item.approved > 0 && <div>{item.approved} approved</div>}
              {item.pending > 0 && <div>{item.pending} pending</div>}
              {item.holidayNames.length > 0 && <div>{item.holidayNames.join(", ")}</div>}
              {!item.approved && !item.pending && !item.holidayNames.length && "—"}
            </div>
          </button>;
        })}
      </div>
    </div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 15, marginTop: 14, fontSize: 12 }}>
      <span style={{ color: "var(--green)" }}>● Approved</span><span style={{ color: "var(--amber)" }}>● Pending</span>
      <span style={{ color: "var(--blue)" }}>● Holiday</span><span style={{ color: "var(--text-muted)" }}>● No matching request</span>
    </div>
    <p style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 0 }}>Calendar shows requested date ranges, not payable leave days. The server calculates leave day totals.</p>
  </section>;
}

function RequestDetails({ row, employees, types, onClose }) {
  return <Modal isOpen title="Leave request details" size="lg" onClose={onClose}
    footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}>
    <div className="detail-grid">
      {[
        ["Employee", employeeLabel(employees.get(row.employee_id), row.employee_id)],
        ["Leave type", typeLabel(types.get(row.leave_type_id), row.leave_type_id)],
        ["Start date", dateLabel(row.start_date)], ["End date", dateLabel(row.end_date)],
        ["Days (server)", row.total_days], ["Status", <StatusBadge status={row.status} />],
        ["Request reason", row.reason], ["Review comment", row.review_comment],
        ["Request ID", row.public_code || getRecordId(row)],
      ].map(([label, value]) => <div className={`detail-item ${label.includes("reason") || label.includes("comment") || label.includes("ID") ? "full-width" : ""}`} key={label}>
        <span className="detail-label">{label}</span><span className="detail-value" style={WRAP}>{value ?? "—"}</span>
      </div>)}
    </div>
  </Modal>;
}

function formFields(kind, types, employees, form, editing) {
  const activeTypes = types.filter((row) => row.status === "active" || getRecordId(row) === form.leave_type_id);
  const typeOptions = [["", "Select leave type"], ...activeTypes.map((row) => [getRecordId(row), typeLabel(row)])];
  if (form.leave_type_id && !typeOptions.some(([id]) => id === form.leave_type_id)) typeOptions.push([form.leave_type_id, "Previously assigned leave type"]);
  if (kind === "request") return [
    { key: "leave_type_id", label: "Leave type", options: typeOptions, required: true, disabled: editing, wide: true },
    { key: "start_date", label: "Start date", type: "date", required: true },
    { key: "end_date", label: "End date", type: "date", required: true, min: form.start_date || undefined },
    { key: "reason", label: "Reason", type: "textarea", required: true, minLength: 3, maxLength: 500, wide: true },
  ];
  if (kind === "type") return [
    { key: "leave_code", label: "Leave code", required: true, minLength: 2, maxLength: 30 },
    { key: "leave_name", label: "Leave name", required: true, minLength: 2, maxLength: 100 },
    { key: "description", label: "Description", type: "textarea", maxLength: 500, wide: true },
    { key: "is_paid", label: "Paid leave", type: "checkbox" },
    { key: "requires_document", label: "Requires documentation", type: "checkbox" },
  ];
  if (kind === "policy") return [
    { key: "leave_type_id", label: "Leave type", options: typeOptions, required: true, disabled: editing, wide: true },
    { key: "annual_entitlement", label: "Annual entitlement (days)", type: "number", min: 0, max: 365, step: "0.01", required: true },
    { key: "accrual_frequency", label: "Accrual frequency", options: [["yearly", "Yearly"], ["monthly", "Monthly"]], required: true },
    { key: "max_balance", label: "Maximum balance (days)", type: "number", min: 0, max: 365, step: "0.01", required: true },
    { key: "minimum_service_days", label: "Minimum service days", type: "number", min: 0, max: 3650, step: 1, required: true },
    { key: "carry_forward_enabled", label: "Enable carry-forward", type: "checkbox", wide: true },
    ...(form.carry_forward_enabled ? [{ key: "carry_forward_limit", label: "Carry-forward limit (days)", type: "number", min: 0.01, max: 365, step: "0.01", required: true, wide: true }] : []),
    { key: "effective_from", label: "Effective from", type: "date", required: true },
    { key: "effective_to", label: "Effective to (optional)", type: "date", min: form.effective_from || undefined },
  ];
  if (kind === "holiday") return [
    { key: "name", label: "Holiday name", required: true, minLength: 2, maxLength: 100 },
    { key: "holiday_date", label: "Holiday date", type: "date", required: true },
    { key: "description", label: "Description", type: "textarea", maxLength: 500, wide: true },
  ];
  if (kind === "initialize") return [
    { key: "employee_id", label: "Employee", required: true, options: [["", "Select employee"], ...employees.filter((emp) => emp.status !== "inactive").map((emp) => [getRecordId(emp), employeeLabel(emp)])], wide: true },
    { key: "leave_type_id", label: "Leave type", required: true, options: typeOptions },
    { key: "year", label: "Leave year", type: "number", required: true, min: 2000, max: 2100, step: 1 },
  ];
  return [{ key: "review_comment", label: "Review comment (optional)", type: "textarea", maxLength: 500, wide: true }];
}

export default function Leave({ onNotify, onLeaveChanged }) {
  const [user] = useState(readUser);
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const canManage = roles.some((role) => ["org_admin", "hr_manager"].includes(role));
  const canReview = canManage || roles.includes("manager");
  const canOwn = Boolean(user?.employee_id);
  const canApply = canOwn && (canManage || roles.includes("employee"));
  const canPolicies = canReview;
  const canHolidays = canManage || roles.includes("employee");
  const [tab, setTab] = useState(canReview ? "requests" : "my");
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [employee, setEmployee] = useState("all");
  const [leaveType, setLeaveType] = useState("all");
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState("");
  const [year, setYear] = useState(() => Number(todayIST().slice(0, 4)));
  const [balanceEmployee, setBalanceEmployee] = useState(canManage ? "" : user?.employee_id || "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const tabs = [
    ...(canReview ? [["requests", "Leave requests"], ["calendar", "Leave calendar"]] : []),
    ["my", "My requests"], ["balances", "Leave balances"], ["types", "Leave types"],
    ...(canPolicies ? [["policies", "Leave policies"]] : []),
    ...(canHolidays ? [["holidays", "Holidays"]] : []),
  ];

  // Avoid reloading lists unnecessarily when unrelated filters change.
  const loadYear = tab === "balances" || tab === "holidays" ? year : tab === "calendar" ? Number(month.slice(0, 4)) : 0;
  const loadEmployee = tab === "balances" ? balanceEmployee : "";
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const jobs = { employees: readAll("/employees/", signal), types: readAll("/leave-types/", signal) };
    if (tab === "requests" || tab === "calendar") jobs.rows = readAll("/leave-requests/", signal);
    else if (tab === "my") jobs.rows = user?.employee_id ? readAll("/leave-requests/my", signal) : Promise.resolve([]);
    else if (tab === "policies") jobs.rows = readAll("/leave-policies/", signal);
    else if (tab === "holidays") jobs.rows = readAll("/holidays/", signal, { year: loadYear });
    else if (tab === "balances") jobs.rows = loadEmployee
      ? getBalances(canManage ? `/leave-balances/employee/${loadEmployee}` : "/leave-balances/my", loadYear, signal)
      : Promise.resolve([]);
    if (tab === "calendar" && canHolidays) jobs.holidays = readAll("/holidays/", signal, { year: loadYear, status: "active" });

    Promise.allSettled(Object.values(jobs)).then((results) => {
      if (signal.aborted) return;
      const data = { ...EMPTY };
      const messages = {};
      Object.keys(jobs).forEach((key, index) => {
        const result = results[index];
        if (result.status === "fulfilled") data[key] = result.value;
        else messages[key] = result.reason?.message || "Unable to load records.";
      });
      if (tab === "types") data.rows = data.types;
      const error = messages.rows || (tab === "types" ? messages.types : "") || "";
      const warnings = [];
      if (messages.employees) warnings.push("Employee directory: " + messages.employees);
      if (messages.types && tab !== "types") warnings.push("Leave types: " + messages.types);
      if (messages.holidays) warnings.push("Holidays: " + messages.holidays);
      setSnapshot({ tab, version, loadYear, loadEmployee, data, error, warnings });
    });
    return () => controller.abort();
  }, [tab, version, loadYear, loadEmployee, canManage, canHolidays, user?.employee_id]);

  const loading = !snapshot || snapshot.tab !== tab || snapshot.version !== version ||
    snapshot.loadYear !== loadYear || snapshot.loadEmployee !== loadEmployee;
  const data = loading ? EMPTY : snapshot.data;
  const error = loading ? "" : snapshot.error;
  const warnings = loading ? [] : snapshot.warnings;
  const employeeMap = new Map(data.employees.map((row) => [getRecordId(row), row]));
  const typeMap = new Map(data.types.map((row) => [getRecordId(row), row]));
  const requestTab = ["requests", "my", "calendar"].includes(tab);
  const employeeName = (id) => employeeLabel(employeeMap.get(id), id || "Unknown employee");
  const leaveName = (id) => typeLabel(typeMap.get(id), id || "Unknown leave type");
  const bounds = monthBounds(month);
  const query = search.trim().toLowerCase();

  function refresh() { setVersion((old) => old + 1); }
  function filter(setter, value) { setter(value); setPage(1); }
  function clearFilters() { setSearch(""); setStatus("all"); setEmployee("all"); setLeaveType("all"); setSelectedDate(""); setPage(1); }
  function switchTab(value) { setTab(value); clearFilters(); }
  function closeDialog() { if (!busyRef.current) { setDialog(null); setFormError(""); } }

  function open(kind, row = null, extra = {}) {
    let initial = {};
    if (kind === "request") initial = {
      leave_type_id: row?.leave_type_id || "", start_date: dateOnly(row?.start_date),
      end_date: dateOnly(row?.end_date), reason: row?.reason || "",
    };
    if (kind === "type") initial = {
      leave_code: row?.leave_code || "", leave_name: row?.leave_name || "", description: row?.description || "",
      is_paid: row ? Boolean(row.is_paid) : true, requires_document: Boolean(row?.requires_document),
    };
    if (kind === "policy") initial = {
      leave_type_id: row?.leave_type_id || "", annual_entitlement: row?.annual_entitlement ?? "",
      accrual_frequency: row?.accrual_frequency || "yearly", max_balance: row?.max_balance ?? "",
      minimum_service_days: row?.minimum_service_days ?? 0, carry_forward_enabled: Boolean(row?.carry_forward_enabled),
      carry_forward_limit: row?.carry_forward_limit ?? 0, effective_from: dateOnly(row?.effective_from) || todayIST(),
      effective_to: dateOnly(row?.effective_to),
    };
    if (kind === "holiday") initial = { name: row?.name || "", holiday_date: dateOnly(row?.holiday_date), description: row?.description || "" };
    if (kind === "initialize") initial = { employee_id: balanceEmployee, leave_type_id: "", year };
    if (kind === "review") initial = { review_comment: "" };
    setDialog({ kind, row, ...extra }); setForm(initial); setFormError("");
  }

  async function run(operation, success, changed = false, after = null) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setFormError("");
    try {
      await operation();
      after?.();
      setDialog(null); refresh();
      onNotify?.(success, "success");
      if (changed) onLeaveChanged?.();
    } catch (error) {
      setFormError(error.message || "Unable to complete action.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  function submit(event) {
    event.preventDefault();
    if (!dialog || busyRef.current) return;
    const { kind, row } = dialog;
    const id = getRecordId(row);
    try {
      if (kind === "request") {
        if (!form.start_date || !form.end_date || form.end_date < form.start_date) throw new Error("Select a valid date range.");
        if (form.reason.trim().length < 3) throw new Error("Enter at least 3 characters for the reason.");
        const payload = { start_date: form.start_date, end_date: form.end_date, reason: form.reason.trim() };
        if (!id) payload.leave_type_id = form.leave_type_id;
        return run(() => apiRequest(id ? `/leave-requests/${id}` : "/leave-requests/", { method: id ? "PUT" : "POST", body: payload }),
          id ? "Leave request updated." : "Leave request submitted.", true, !id ? () => switchTab("my") : null);
      }
      if (kind === "review") {
        return run(() => apiRequest(`/leave-requests/${id}/review`, { method: "PATCH",
          body: { status: dialog.nextStatus, review_comment: form.review_comment.trim() || null } }),
          `Leave request ${dialog.nextStatus}.`, true);
      }
      if (kind === "cancel") return run(() => apiRequest(`/leave-requests/${id}/cancel`, { method: "PATCH" }), "Leave request cancelled.", true);
      if (kind === "toggle") return run(() => apiRequest(`${dialog.path}${id}/status`, { method: "PATCH", body: { status: dialog.nextStatus } }), `Record marked ${dialog.nextStatus}.`);
      if (kind === "initialize") {
        const selectedYear = Number(form.year);
        if (!Number.isInteger(selectedYear) || selectedYear < 2000 || selectedYear > 2100 || !form.employee_id || !form.leave_type_id) throw new Error("Choose an employee, leave type and valid year.");
        return run(() => apiRequest("/leave-balances/initialize", { method: "POST", body: { employee_id: form.employee_id, leave_type_id: form.leave_type_id, year: selectedYear } }),
          "Leave balance initialized.", false, () => { setBalanceEmployee(form.employee_id); setYear(selectedYear); setPage(1); });
      }
      const paths = { type: "/leave-types/", policy: "/leave-policies/", holiday: "/holidays/" };
      if (paths[kind]) {
        let payload;
        if (kind === "type") {
          if (form.leave_code.trim().length < 2 || form.leave_name.trim().length < 2) throw new Error("Leave code and name must be at least 2 characters.");
          payload = { leave_code: form.leave_code.trim().toUpperCase(), leave_name: form.leave_name.trim(), description: form.description.trim() || null,
            is_paid: Boolean(form.is_paid), requires_document: Boolean(form.requires_document) };
        } else if (kind === "policy") payload = policyPayload(form, Boolean(id));
        else {
          if (form.name.trim().length < 2 || !form.holiday_date) throw new Error("Enter a holiday name and date.");
          payload = { name: form.name.trim(), holiday_date: form.holiday_date, description: form.description.trim() || null };
        }
        return run(() => apiRequest(paths[kind] + (id || ""), { method: id ? "PUT" : "POST", body: payload }),
          `${kind === "type" ? "Leave type" : kind === "policy" ? "Leave policy" : "Holiday"} ${id ? "updated" : "created"}.`);
      }
    } catch (error) { setFormError(error.message || "Invalid form data."); }
  }

  const employeeOptions = [["all", "All employees"], ...data.employees.map((row) => [getRecordId(row), employeeLabel(row)])];
  const typeOptions = [["all", "All leave types"], ...data.types.map((row) => [getRecordId(row), typeLabel(row)])];
  for (const row of data.rows) {
    if (row.employee_id && !employeeOptions.some(([id]) => id === row.employee_id)) employeeOptions.push([row.employee_id, employeeName(row.employee_id)]);
    if (row.leave_type_id && !typeOptions.some(([id]) => id === row.leave_type_id)) typeOptions.push([row.leave_type_id, leaveName(row.leave_type_id)]);
  }

  const matching = data.rows.filter((row) => {
    if (status !== "all" && row.status !== status) return false;
    if (requestTab && employee !== "all" && row.employee_id !== employee) return false;
    if ((requestTab || tab === "balances" || tab === "policies") && leaveType !== "all" && row.leave_type_id !== leaveType) return false;
    if (tab === "calendar" && !overlap(row, bounds.start, bounds.end)) return false;
    return !query || [
      row.employee_id && employeeName(row.employee_id), row.leave_type_id && leaveName(row.leave_type_id),
      row.leave_code, row.leave_name, row.name, row.description, row.status,
      row.start_date, row.end_date, row.holiday_date,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
  });
  const calendarRequests = matching.filter((row) => row.status === "approved" || row.status === "pending");
  const filtered = tab === "calendar" && selectedDate ? matching.filter((row) => overlap(row, selectedDate, selectedDate)) : matching;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const statusColumn = { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> };
  const typeColumn = { key: "leave_type_id", label: "Leave type", render: (row) => leaveName(row.leave_type_id) };
  const employeeColumn = { key: "employee_id", label: "Employee", render: (row) => employeeName(row.employee_id) };
  const button = (label, action, variant = "secondary") =>
    <button type="button" className={`btn btn-${variant} btn-sm`} disabled={busy} onClick={action}>{label}</button>;
  const manageColumn = (kind, path) => ({ key: "actions", label: "Actions", render: (row) =>
    canManage ? <div className="table-actions">
      {button("Edit", () => open(kind, row))}
      {button(row.status === "active" ? "Deactivate" : "Activate", () => open("toggle", row, { path, nextStatus: row.status === "active" ? "inactive" : "active" }))}
    </div> : "—" });

  const requestColumns = [
    employeeColumn, typeColumn,
    { key: "start_date", label: "Start date", render: (row) => dateLabel(row.start_date) },
    { key: "end_date", label: "End date", render: (row) => dateLabel(row.end_date) },
    { key: "total_days", label: "Days (server)" }, statusColumn,
    { key: "actions", label: "Actions", render: (row) => <div className="table-actions">
      {button("View", () => open("details", row))}
      {row.status === "pending" && canReview && <>
        {button("Approve", () => open("review", row, { nextStatus: "approved" }), "success")}
        {button("Reject", () => open("review", row, { nextStatus: "rejected" }), "danger")}
      </>}
      {row.status === "pending" && canApply && row.employee_id === user?.employee_id && <>
        {button("Edit", () => open("request", row))}
        {button("Cancel", () => open("cancel", row))}
      </>}
    </div> },
  ];
  const columns = requestTab ? requestColumns : tab === "types" ? [
    { key: "leave_code", label: "Code" }, { key: "leave_name", label: "Name" },
    { key: "description", label: "Description", render: (row) => <span style={WRAP}>{row.description || "—"}</span> },
    { key: "is_paid", label: "Paid", render: (row) => row.is_paid ? "Yes" : "No" },
    { key: "requires_document", label: "Document required", render: (row) => row.requires_document ? "Yes" : "No" },
    statusColumn, ...(canManage ? [manageColumn("type", "/leave-types/")] : []),
  ] : tab === "policies" ? [
    typeColumn, { key: "annual_entitlement", label: "Annual days", render: (row) => numberLabel(row.annual_entitlement) },
    { key: "accrual_frequency", label: "Accrual" }, { key: "max_balance", label: "Max balance", render: (row) => numberLabel(row.max_balance) },
    { key: "carry_forward_limit", label: "Carry-forward", render: (row) => row.carry_forward_enabled ? numberLabel(row.carry_forward_limit) : "Disabled" },
    { key: "minimum_service_days", label: "Min. service days" },
    { key: "effective_from", label: "Effective from", render: (row) => dateLabel(row.effective_from) },
    { key: "effective_to", label: "Effective to", render: (row) => dateLabel(row.effective_to) },
    statusColumn, ...(canManage ? [manageColumn("policy", "/leave-policies/")] : []),
  ] : tab === "holidays" ? [
    { key: "name", label: "Holiday" }, { key: "holiday_date", label: "Date", render: (row) => dateLabel(row.holiday_date) },
    { key: "description", label: "Description", render: (row) => <span style={WRAP}>{row.description || "—"}</span> },
    statusColumn, ...(canManage ? [manageColumn("holiday", "/holidays/")] : []),
  ] : [
    typeColumn, { key: "year", label: "Year" },
    ...[["opening_balance", "Opening"], ["accrued", "Accrued"], ["carry_forward", "Carry-forward"], ["adjusted", "Adjusted"],
      ["used", "Used"], ["pending", "Pending"], ["available_balance", "Available"]].map(([key, label]) =>
      ({ key, label, render: (row) => key === "available_balance" ? <strong style={{ color: "var(--accent-text)" }}>{numberLabel(row[key])}</strong> : numberLabel(row[key]) })),
  ];
  const sum = (key) => {
    if (!filtered.length) return null;
    const values = filtered.map((row) => row[key]);
    return values.every((value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)))
      ? values.reduce((total, value) => total + Number(value), 0) : null;
  };
  const title = dialog?.kind === "review" ? (dialog.nextStatus === "approved" ? "Approve leave request" : "Reject leave request")
    : dialog?.kind === "cancel" ? "Cancel leave request" : dialog?.kind === "toggle" ? "Change record status"
    : dialog?.kind === "initialize" ? "Initialize employee leave balance"
    : `${dialog?.row ? "Edit" : "Add"} ${({ request: "leave request", type: "leave type", policy: "leave policy", holiday: "holiday" })[dialog?.kind] || ""}`;

  return <div className="page-section" style={{ minWidth: 0 }}>
    <header className="page-header">
      <div><h1>Leave management</h1><p className="page-subtitle">Manage leave requests, entitlements, policies and holidays.</p></div>
      <div className="page-actions">
        <button type="button" className="btn btn-secondary" disabled={loading || busy} onClick={refresh}>Refresh</button>
        {canApply && requestTab && <button type="button" className="btn btn-primary" disabled={loading || busy || !data.types.some((row) => row.status === "active")}
          onClick={() => open("request")}>+ Request leave</button>}
        {canManage && tab === "types" && button("+ Add leave type", () => open("type"), "primary")}
        {canManage && tab === "policies" && <button type="button" className="btn btn-primary" disabled={loading || busy || !data.types.some((row) => row.status === "active")} onClick={() => open("policy")}>+ Add policy</button>}
        {canManage && tab === "holidays" && button("+ Add holiday", () => open("holiday"), "primary")}
        {canManage && tab === "balances" && <button type="button" className="btn btn-primary" disabled={loading || busy || !data.employees.some((row) => row.status !== "inactive") || !data.types.some((row) => row.status === "active")}
          onClick={() => open("initialize")}>Initialize balance</button>}
      </div>
    </header>
    <section className="panel-card" style={{ minWidth: 0 }}>
      <div className="tabs-bar" style={{ marginBottom: 20, overflowX: "auto" }} aria-label="Leave views">
        {tabs.map(([key, label]) => <button key={key} type="button" className={`tab-btn ${tab === key ? "active" : ""}`}
          disabled={busy} aria-pressed={tab === key} onClick={() => switchTab(key)}>{label}</button>)}
      </div>
      <ErrorMessage message={error} onRetry={refresh} />
      {warnings.map((message) => <p key={message} role="status" style={{ color: "var(--amber)", fontSize: 12 }}>{message}</p>)}
      {!error && <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
        {requestTab && <div style={GRID}>
          <Stat label="Matching requests" value={loading ? "—" : filtered.length} tone="blue" />
          <Stat label="Pending" value={loading ? "—" : filtered.filter((row) => row.status === "pending").length} tone="amber" />
          <Stat label="Approved" value={loading ? "—" : filtered.filter((row) => row.status === "approved").length} tone="green" />
          <Stat label="Rejected / cancelled" value={loading ? "—" : filtered.filter((row) => ["rejected", "cancelled"].includes(row.status)).length} tone="red" />
        </div>}
        {tab === "balances" && loadEmployee && <div style={GRID}>
          <Stat label="Available days (all selected types)" value={loading ? "—" : numberLabel(sum("available_balance"))} tone="green" />
          <Stat label="Used days" value={loading ? "—" : numberLabel(sum("used"))} tone="blue" />
          <Stat label="Pending days" value={loading ? "—" : numberLabel(sum("pending"))} tone="amber" />
        </div>}
        <div className="toolbar" style={{ alignItems: "flex-end", gap: 12 }}>
          {tab === "calendar" && <label style={LABEL}>Month<input className="filter-input" style={INPUT} type="month" value={month}
            onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setSelectedDate(""); setPage(1); } }} /></label>}
          {(tab === "balances" || tab === "holidays") && <SelectFilter label="Year" value={String(year)}
            options={Array.from({ length: 101 }, (_, index) => [String(2000 + index), String(2000 + index)])}
            onChange={(value) => filter(setYear, Number(value))} />}
          {tab === "balances" && canManage && <SelectFilter label="Employee" value={balanceEmployee}
            options={[["", "Select employee"], ...data.employees.map((row) => [getRecordId(row), employeeLabel(row)])]}
            onChange={(value) => filter(setBalanceEmployee, value)} />}
          {requestTab && tab !== "my" && <SelectFilter label="Employee" value={employee} options={employeeOptions} onChange={(value) => filter(setEmployee, value)} />}
          {(requestTab || tab === "balances" || tab === "policies") &&
            <SelectFilter label="Leave type" value={leaveType} options={typeOptions} onChange={(value) => filter(setLeaveType, value)} />}
          {tab !== "balances" && <SelectFilter label="Status" value={status} options={requestTab ? STATUS_OPTIONS : ACTIVE_OPTIONS}
            onChange={(value) => filter(setStatus, value)} />}
          {tab !== "balances" && <SearchBar value={search} onChange={(value) => filter(setSearch, value)} placeholder={requestTab ? "Search employee or leave type" : "Search records"} />}
          <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Clear filters</button>
          {requestTab && <button type="button" className="btn btn-secondary" disabled={loading || !filtered.length}
            onClick={() => exportRequests(filtered, employeeMap, typeMap, tab === "calendar" ? month : todayIST())}>Export CSV</button>}
        </div>
        {tab === "calendar" && !loading && <>
          {!canHolidays && <p style={{ color: "var(--text-muted)", fontSize: 12 }}>Your role does not have access to holiday records.</p>}
          <LeaveCalendar month={month} requests={calendarRequests} holidays={data.holidays} selected={selectedDate}
            onSelect={(value) => filter(setSelectedDate, value)} />
          {selectedDate && <div style={{ padding: 12, borderRadius: 8, background: "var(--surface-alt)", color: "var(--text-muted)", fontSize: 13 }}>
            Selected date: {dateLabel(selectedDate)}
            {data.holidays.filter((row) => dateOnly(row.holiday_date) === selectedDate).map((row) =>
              <div key={getRecordId(row)}>Holiday: {row.name}</div>)}
          </div>}
        </>}
        {tab === "my" && !canOwn ? <div className="empty-state"><h3>No linked employee profile</h3><p>Your account must be linked to an employee to submit personal leave requests.</p></div>
          : tab === "balances" && !balanceEmployee ? <div className="empty-state"><h3>{canManage ? "Select an employee" : "No linked employee profile"}</h3>
            <p>{canManage ? "Choose an employee and year to view initialized balances." : "Personal balances require a linked employee record."}</p></div>
          : <>
            <DataTable columns={columns} rows={filtered.slice((safePage - 1) * pageSize, safePage * pageSize)} loading={loading}
              emptyTitle={tab === "balances" ? "No balances found" : "No matching records"}
              emptyDescription={tab === "balances" ? "No balance matches this employee, year and leave type. HR can initialize a balance if needed." : "Change the filters or add a record where supported."} />
            {!loading && <div className="toolbar">
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                Rows per page <select className="filter-select" value={pageSize} onChange={(event) => filter(setPageSize, Number(event.target.value))}>
                  {[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <Pagination page={safePage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
            </div>}
          </>}
        {tab === "balances" && <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>Balances and entitlements are calculated and maintained by the backend. Initialization uses the active policy for the selected year.</p>}
      </div>}
    </section>

    {dialog?.kind === "details" && <RequestDetails row={dialog.row} employees={employeeMap} types={typeMap} onClose={closeDialog} />}
    {dialog && dialog.kind !== "details" && <Modal isOpen title={title} size={["policy", "request", "initialize"].includes(dialog.kind) ? "lg" : "md"}
      onClose={closeDialog} footer={<>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={closeDialog}>Close</button>
        <button type="submit" form="leave-edit-form" className={`btn btn-${dialog.kind === "review" && dialog.nextStatus === "rejected" || dialog.kind === "cancel" ? "danger" : "primary"}`} disabled={busy}>
          {busy ? "Saving..." : dialog.kind === "review" ? (dialog.nextStatus === "approved" ? "Approve" : "Reject") :
            dialog.kind === "cancel" ? "Cancel request" : dialog.kind === "initialize" ? "Initialize balance" : dialog.kind === "toggle" ? "Confirm change" : "Save"}
        </button>
      </>}>
      <ErrorMessage message={formError} />
      <form className="form-grid" id="leave-edit-form" onSubmit={submit}>
        {dialog.kind === "review" && <div className="form-field full-width">
          <strong>{employeeName(dialog.row.employee_id)} · {leaveName(dialog.row.leave_type_id)}</strong>
          <p>{dateLabel(dialog.row.start_date)} – {dateLabel(dialog.row.end_date)} · {dialog.row.total_days} days</p>
          <p style={WRAP}>Reason: {dialog.row.reason || "—"}</p>
        </div>}
        {dialog.kind === "cancel" ? <p className="form-field full-width">Cancel this pending request from {dateLabel(dialog.row.start_date)} to {dateLabel(dialog.row.end_date)}?</p>
          : dialog.kind === "toggle" ? <p className="form-field full-width">Mark this record as {dialog.nextStatus}? Existing leave history is retained.</p>
          : <>
            {formFields(dialog.kind, data.types, data.employees, form, Boolean(dialog.row)).map((definition) =>
              <Field key={definition.key} definition={definition} form={form} disabled={busy}
                change={(key, value) => { setForm((old) => ({ ...old, [key]: value })); setFormError(""); }} />)}
            {dialog.kind === "policy" && <p className="form-field full-width" style={{ color: "var(--text-muted)", fontSize: 12 }}>The backend validates effective dates, duplicate policies and entitlement limits.</p>}
            {dialog.kind === "initialize" && <p className="form-field full-width" style={{ color: "var(--text-muted)", fontSize: 12 }}>This creates the employee’s balance using the applicable policy. It does not replace an existing balance.</p>}
            {dialog.kind === "request" && <p className="form-field full-width" style={{ color: "var(--text-muted)", fontSize: 12 }}>The server calculates chargeable days, checks balances and validates the date range. {typeMap.get(form.leave_type_id)?.requires_document && "This leave type requires documentation; contact HR to submit it separately."}</p>}
          </>}
      </form>
    </Modal>}
  </div>;
}

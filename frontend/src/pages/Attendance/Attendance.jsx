import { useEffect, useRef, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import {
  applyAttendanceCorrection,
  approveAttendanceCorrection,
  checkIn,
  checkOut,
  createAttendanceCorrection,
  rejectAttendanceCorrection,
} from "../../services/attendanceService";
import { apiRequest, buildQueryString } from "../../services/api";
import { getRecordId } from "../../utils/formatters";

const PAGE_SIZE = 10;
const API_PAGE_SIZE = 100;
const MAX_RECORDS = 5000;
const TZ = "Asia/Kolkata";
const EMPTY = { records: [], employees: [], sessions: [] };
const CORRECTION_TYPES = [
  ["missing_check_in", "Missing check-in"],
  ["missing_check_out", "Missing check-out"],
  ["adjust_check_in", "Adjust check-in"],
  ["adjust_check_out", "Adjust check-out"],
];
const REPORT_STATUS = [
  ["all", "All statuses"],
  ["completed", "Completed"],
  ["incomplete", "Incomplete"],
  ["invalid", "Needs review"],
];
const CORRECTION_STATUS = [
  ["all", "All statuses"],
  ["pending", "Pending"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["applied", "Applied"],
];
const LABEL_STYLE = {
  display: "grid", gap: 6, flex: "1 1 140px",
  minWidth: 0, fontSize: 12, color: "var(--text-muted)",
};
const INPUT_STYLE = { width: "100%", minWidth: 0 };
const GRID_STYLE = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))",
  gap: 12,
};

function storedUser() {
  try {
    return JSON.parse(sessionStorage.getItem("auth_user") || "null");
  } catch {
    return null;
  }
}

function timestamp(value) {
  if (typeof value === "number") return value;
  if (!value) return NaN;
  const text = String(value);
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(text) ? text : text + "Z");
}

function dayKey(value) {
  const time = timestamp(value);
  if (!Number.isFinite(time)) return "";
  return new Date(time + 330 * 60000).toISOString().slice(0, 10);
}

function dateTime(value) {
  const time = timestamp(value);
  if (!Number.isFinite(time)) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ, day: "numeric", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(time);
}

function hours(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return "—";
  const whole = Math.max(0, Math.floor(minutes));
  return `${Math.floor(whole / 60)}h ${whole % 60}m`;
}

function employeeLabel(employee, fallback = "Unknown employee") {
  const name = employee?.full_name?.trim();
  const code = employee?.employee_code;
  return name && code ? `${name} (${code})` : name || code || fallback;
}

async function fetchAll(path, signal) {
  const rows = new Map();
  for (let skip = 0; skip <= MAX_RECORDS; skip += API_PAGE_SIZE) {
    const result = await apiRequest(
      path + buildQueryString({ skip, limit: API_PAGE_SIZE }), { signal },
    );
    if (!Array.isArray(result)) throw new Error("Unexpected API response.");
    if (skip + result.length > MAX_RECORDS) {
      throw new Error("More than 5,000 records. Server-side reporting is required.");
    }
    for (const row of result) {
      const id = getRecordId(row);
      if (!id) throw new Error("A returned record is missing its ID.");
      rows.set(id, row);
    }
    if (result.length < API_PAGE_SIZE) return [...rows.values()];
  }
  throw new Error("Unable to retrieve the complete history.");
}

function pairSessions(events) {
  const groups = new Map();
  for (const event of events) {
    if (!event.employee_id || !Number.isFinite(timestamp(event.event_time))) {
      throw new Error("An attendance event is missing its employee or valid time.");
    }
    const type = event.event_type;
    if (type !== "check_in" && type !== "check_out") {
      throw new Error("An attendance event has an unrecognized type.");
    }
    const key = JSON.stringify([
      event.employee_id, event.session_id || `unmatched-${getRecordId(event)}`,
    ]);
    if (!groups.has(key)) {
      groups.set(key, { id: key, employee_id: event.employee_id, ins: [], outs: [] });
    }
    groups.get(key)[type === "check_in" ? "ins" : "outs"].push(event);
  }
  return [...groups.values()].map((group) => {
    const sorted = (rows) => [...rows].sort((a, b) => timestamp(a.event_time) - timestamp(b.event_time));
    const checkIn = sorted(group.ins)[0];
    const checkOut = sorted(group.outs)[0];
    const inTime = checkIn?.event_time ?? null;
    const outTime = checkOut?.event_time ?? null;
    const duplicate = group.ins.length > 1 || group.outs.length > 1;
    const valid = !duplicate && checkIn && checkOut && timestamp(outTime) > timestamp(inTime);
    return {
      id: group.id,
      employee_id: group.employee_id,
      date: dayKey(inTime || outTime),
      check_in: inTime,
      check_out: outTime,
      minutes: valid ? (timestamp(outTime) - timestamp(inTime)) / 60000 : null,
      status: valid ? "completed" : duplicate || (checkIn && checkOut) ? "invalid" : "incomplete",
      source: checkIn?.source || checkOut?.source || "",
    };
  }).sort((a, b) => timestamp(b.check_in || b.check_out) - timestamp(a.check_in || a.check_out));
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function exportCSV(rows, employeeMap, month) {
  const headers = ["Employee name", "Employee code", "Employee ID", "Date (IST)", "Check-in (IST)",
    "Check-out (IST)", "Recorded minutes", "Status", "Source"];
  const body = rows.map((row) => {
    const emp = employeeMap.get(row.employee_id);
    return [emp?.full_name || "", emp?.employee_code || "", row.employee_id,
      row.date, row.check_in ? dateTime(row.check_in) : "",
      row.check_out ? dateTime(row.check_out) : "",
      row.minutes == null ? "" : Math.floor(row.minutes), row.status, row.source];
  });
  const csv = [headers, ...body].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `attendance-report-${month}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SelectFilter({ label, value, options, onChange }) {
  return (
    <label style={LABEL_STYLE}>
      <span>{label}</span>
      <select className="filter-select" style={INPUT_STYLE} value={value}
        onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

function SummaryCard({ label, value, tone }) {
  return (
    <article style={{
      background: "var(--surface-alt)", border: "1px solid var(--border)",
      borderRadius: 12, padding: 16, minWidth: 0,
    }}>
      <div style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 9 }}>{label}</div>
      <strong style={{ fontSize: 25, color: `var(--${tone}, var(--text))`, overflowWrap: "anywhere" }}>
        {value}
      </strong>
    </article>
  );
}

function SessionBadge({ status }) {
  const tone = status === "completed" ? "green" : status === "invalid" ? "red" : "amber";
  return <span className="status-badge" style={{
    color: `var(--${tone})`, background: `var(--${tone}-bg)`,
  }}>{status === "invalid" ? "Needs review" : status === "completed" ? "Completed" : "Incomplete"}</span>;
}

function Calendar({ month, sessions, selected, onSelect }) {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const totals = new Map();
  for (const row of sessions) {
    const current = totals.get(row.date) || { count: 0, attention: 0 };
    current.count++;
    if (row.status !== "completed") current.attention++;
    totals.set(row.date, current);
  }
  const heading = first.toLocaleDateString("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });
  return (
    <section style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16, minWidth: 0 }}>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <div><h3 style={{ margin: 0 }}>{heading}</h3>
          <p style={{ margin: "5px 0 0", color: "var(--text-muted)", fontSize: 12 }}>
            Select a date to filter sessions.
          </p></div>
        {selected && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSelect("")}>Clear day</button>}
      </div>
      <div style={{ overflowX: "auto", padding: 3 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(46px, 1fr))", gap: 6 }}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div key={day} style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 11, padding: 5 }}>{day}</div>
          ))}
          {Array.from({ length: offset }, (_, index) => <div key={`blank-${index}`} />)}
          {Array.from({ length: count }, (_, index) => {
            const date = `${month}-${String(index + 1).padStart(2, "0")}`;
            const info = totals.get(date);
            const tone = !info ? "none" : info.attention ? "amber" : "green";
            return <button key={date} type="button"
              aria-label={`${date}, ${info?.count || 0} sessions`}
              aria-pressed={selected === date}
              onClick={() => onSelect(selected === date ? "" : date)}
              style={{
                minHeight: 62, borderRadius: 8, padding: 7, cursor: "pointer",
                textAlign: "left", display: "grid", alignContent: "space-between", gap: 5,
                background: tone === "none" ? "var(--surface-alt)" : `var(--${tone}-bg)`,
                color: tone === "none" ? "var(--text-muted)" : `var(--${tone})`,
                border: selected === date ? "2px solid var(--accent)" : "1px solid var(--border)",
              }}>
              <strong>{index + 1}</strong>
              <span style={{ fontSize: 10 }}>{info ? `${info.count} session${info.count === 1 ? "" : "s"}` : "—"}</span>
            </button>;
          })}
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 15, marginTop: 12, fontSize: 12 }}>
        <span style={{ color: "var(--green)" }}>● Completed</span>
        <span style={{ color: "var(--amber)" }}>● Needs attention</span>
        <span style={{ color: "var(--text-muted)" }}>● No recorded session</span>
      </div>
    </section>
  );
}

function Report({ sessions, employees, employeeMap, loading }) {
  const [month, setMonth] = useState(() => dayKey(Date.now()).slice(0, 7));
  const [employee, setEmployee] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(1);
  const employeeOptions = [["all", "All employees"], ...employees.map((emp) => [getRecordId(emp), employeeLabel(emp)])];
  // Keep orphan employee records visible and selectable even if the directory lookup failed.
  for (const id of new Set(sessions.map((row) => row.employee_id))) {
    if (!employeeMap.has(id)) employeeOptions.push([id, `Employee ${id}`]);
  }
  const query = search.trim().toLowerCase();
  const monthly = sessions.filter((row) =>
    row.date.startsWith(month) &&
    (employee === "all" || row.employee_id === employee) &&
    (!query || employeeLabel(employeeMap.get(row.employee_id), row.employee_id).toLowerCase().includes(query)),
  );
  const filtered = monthly.filter((row) =>
    (!selected || row.date === selected) && (status === "all" || status === row.status),
  );
  const completed = filtered.filter((row) => row.status === "completed").length;
  const totalMinutes = filtered.reduce((sum, row) => sum + (row.minutes || 0), 0);
  const checkedIn = new Set(filtered.filter((row) => row.check_in).map((row) => row.employee_id)).size;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const setFilter = (setter, value) => { setter(value); setPage(1); };
  const columns = [
    { key: "employee_id", label: "Employee", render: (row) => employeeLabel(employeeMap.get(row.employee_id), row.employee_id) },
    { key: "date", label: "Session date (IST)" },
    { key: "check_in", label: "Check-in (IST)", render: (row) => dateTime(row.check_in) },
    { key: "check_out", label: "Check-out (IST)", render: (row) => dateTime(row.check_out) },
    { key: "minutes", label: "Recorded hours", render: (row) => <strong>{hours(row.minutes)}</strong> },
    { key: "status", label: "Status", render: (row) => <SessionBadge status={row.status} /> },
  ];
  return (
    <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
      <div className="toolbar">
        <div><h2 style={{ margin: 0, fontSize: 18 }}>Attendance reports</h2>
          <p className="page-subtitle">Sessions are assigned to their check-in date in IST.</p></div>
        <button type="button" className="btn btn-primary" disabled={loading || !filtered.length}
          onClick={() => exportCSV(filtered, employeeMap, month)}>Export CSV</button>
      </div>
      <div style={GRID_STYLE}>
        <SummaryCard label="Employees checked in" value={loading ? "—" : checkedIn} tone="blue" />
        <SummaryCard label="Completed sessions" value={loading ? "—" : completed} tone="green" />
        <SummaryCard label="Incomplete / needs review" value={loading ? "—" : filtered.length - completed} tone="amber" />
        <SummaryCard label="Recorded working hours" value={loading ? "—" : hours(totalMinutes)} tone="purple" />
      </div>
      <div className="toolbar" style={{ alignItems: "flex-end" }}>
        <label style={LABEL_STYLE}>Month
          <input type="month" className="filter-input" style={INPUT_STYLE} value={month}
            onChange={(event) => {
              if (event.target.value) { setMonth(event.target.value); setSelected(""); setPage(1); }
            }} />
        </label>
        <SelectFilter label="Employee" value={employee} options={employeeOptions}
          onChange={(value) => { setFilter(setEmployee, value); setSelected(""); }} />
        <SelectFilter label="Session status" value={status} options={REPORT_STATUS}
          onChange={(value) => setFilter(setStatus, value)} />
        <SearchBar value={search} onChange={(value) => setFilter(setSearch, value)} placeholder="Search name or code" />
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          setEmployee("all"); setStatus("all"); setSearch(""); setSelected(""); setPage(1);
        }}>Clear filters</button>
      </div>
      {!loading && <Calendar month={month} sessions={monthly} selected={selected}
        onSelect={(date) => setFilter(setSelected, date)} />}
      <div><h3 style={{ margin: "0 0 6px" }}>Attendance sessions</h3>
        <p className="page-subtitle">{selected || month} · {loading ? "Loading..." : `${filtered.length} sessions`}</p></div>
      <DataTable columns={columns} rows={filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)}
        loading={loading} emptyTitle="No matching attendance sessions"
        emptyDescription="Change the month, employee or status filter." />
      {!loading && <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />}
      <p style={{ color: "var(--text-muted)", fontSize: 12, margin: 0 }}>
        Only valid completed sessions contribute to recorded hours. No recorded session does not mean absent.
      </p>
    </div>
  );
}

function newCorrection() {
  return { correction_type: "missing_check_in", attendance_date: "", original_event_id: "", proposed_event_time: "", reason: "" };
}

function Details({ row, employeeMap, close, correction = false }) {
  if (!row) return null;
  const values = correction ? [
    ["Employee", employeeLabel(employeeMap.get(row.employee_id), row.employee_id)],
    ["Correction ID", row.public_code || row.id],
    ["Correction type", row.correction_type?.replaceAll("_", " ")],
    ["Attendance date", row.attendance_date], ["Proposed time (IST)", dateTime(row.proposed_event_time)],
    ["Status", <StatusBadge status={row.status} />],
    ["Request reason", row.reason], ["Review reason", row.review_reason],
    ["Reviewed at (IST)", dateTime(row.reviewed_at)], ["Applied at (IST)", dateTime(row.applied_at)],
    ["Original event ID", row.original_event_id], ["Applied event ID", row.applied_event_id],
  ] : [
    ["Employee", employeeLabel(employeeMap.get(row.employee_id), row.employee_id)],
    ["Event type", <StatusBadge status={row.event_type} />],
    ["Event time (IST)", dateTime(row.event_time)], ["Source", row.source],
    ["Shift", row.shift ? [row.shift.code, row.shift.name].join(" · ") : "No shift recorded"],
    ...(row.shift ? [
      ["Shift date", row.shift.work_date],
      ["Planned hours", row.shift.start.slice(11, 16) + " – " + row.shift.end.slice(11, 16) +
        (row.shift.start.slice(0, 10) === row.shift.end.slice(0, 10) ? "" : " (+1 day)") +
        " · " + row.shift.timezone],
      ["Assigned by", row.shift.source],
    ] : []),
    ["Event ID", row.public_code || row.id], ["Session ID", row.session_id],
  ];
  return <Modal isOpen title={correction ? "Correction details" : "Attendance event details"} onClose={close}
    footer={<button type="button" className="btn btn-secondary" onClick={close}>Close</button>}>
    <div className="detail-grid">{values.map(([label, value]) =>
      <div key={label} className={`detail-item ${label.includes("reason") || label.includes("ID") ? "full-width" : ""}`}>
        <span className="detail-label">{label}</span>
        <span className="detail-value" style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{value || "—"}</span>
      </div>,
    )}</div>
  </Modal>;
}

export default function Attendance({ onNotify, onAttendanceChanged }) {
  const [user] = useState(storedUser);
  const roles = Array.isArray(user?.role_names) ? user.role_names : [];
  const canReview = roles.some((role) => ["org_admin", "hr_manager"].includes(role));
  const canRequest = Boolean(user?.employee_id && roles.includes("employee"));
  const canClock = Boolean(user?.employee_id && roles.some((role) =>
    ["employee", "manager", "hr_manager", "org_admin"].includes(role)));
  const canOrganization = roles.some((role) => ["org_admin", "hr_manager", "manager"].includes(role));
  const [activeTab, setActiveTab] = useState(canOrganization ? "organization" : "my");
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [eventFilter, setEventFilter] = useState("all");
  const [correctionStatus, setCorrectionStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [correctionForm, setCorrectionForm] = useState(newCorrection);
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);

  const tabs = [
    ...(canOrganization ? [["organization", "Organization attendance"]] : []),
    ["my", "My history"],
    ...(canReview || canRequest ? [["corrections", "Corrections"]] : []),
    ...(canOrganization ? [["reports", "Attendance reports"]] : []),
  ];

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const noProfile = activeTab === "my" && !user?.employee_id;
    const path = activeTab === "my" ? "/attendance/my-history"
      : activeTab === "corrections" ? (canReview ? "/attendance/corrections" : "/attendance/corrections/my-requests")
      : "/attendance/organization";

    async function load() {
      try {
        if (noProfile) {
          if (!signal.aborted) setSnapshot({ activeTab, version, data: EMPTY, error: "", warning: "" });
          return;
        }
        const [recordResult, employeeResult] = await Promise.allSettled([
          fetchAll(path, signal),
          fetchAll("/employees/", signal),
        ]);
        if (signal.aborted) return;
        if (recordResult.status === "rejected") throw recordResult.reason;
        const records = recordResult.value;
        const employees = employeeResult.status === "fulfilled" ? employeeResult.value : [];
        setSnapshot({
          activeTab, version,
          data: { records, employees, sessions: activeTab === "reports" ? pairSessions(records) : [] },
          error: "",
          warning: employeeResult.status === "rejected"
            ? "Employee directory could not be loaded. Employee IDs may appear instead of names." : "",
        });
      } catch (error) {
        if (!signal.aborted) setSnapshot({
          activeTab, version, data: EMPTY,
          error: error.message || "Unable to load attendance.", warning: "",
        });
      }
    }
    load();
    return () => controller.abort();
  }, [activeTab, version, canReview, user?.employee_id]);

  const loading = !snapshot || snapshot.activeTab !== activeTab || snapshot.version !== version;
  const data = loading ? EMPTY : snapshot.data;
  const error = loading ? "" : snapshot.error;
  const warning = loading ? "" : snapshot.warning;
  const employeeMap = new Map(data.employees.map((employee) => [getRecordId(employee), employee]));
  const employeeOptions = [["all", "All employees"], ...data.employees.map((employee) => [getRecordId(employee), employeeLabel(employee)])];
  for (const id of new Set(data.records.map((row) => row.employee_id).filter(Boolean))) {
    if (!employeeMap.has(id)) employeeOptions.push([id, `Employee ${id}`]);
  }

  function refresh() { setVersion((previous) => previous + 1); }
  function selectTab(tab) {
    setActiveTab(tab); setSearch(""); setDateFilter(""); setEmployeeFilter("all");
    setEventFilter("all"); setCorrectionStatus("all"); setPage(1); setActionError("");
  }
  function updateFilter(setter, value) { setter(value); setPage(1); }
  function clearFilters() {
    setSearch(""); setDateFilter(""); setEmployeeFilter("all");
    setEventFilter("all"); setCorrectionStatus("all"); setPage(1);
  }
  function closeDialog() { if (!busyRef.current) { setDialog(null); setFormError(""); } }
  function openDialog(kind, row = null) {
    setDialog({ kind, row }); setReason(""); setFormError("");
    if (kind === "request") setCorrectionForm(newCorrection());
  }

  async function runAction(kind, operation, success, changed = false, isDialog = true) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(kind); setFormError(""); setActionError("");
    try {
      await operation();
      if (isDialog) setDialog(null);
      onNotify?.(success, "success");
      refresh();
      if (changed) onAttendanceChanged?.();
    } catch (error) {
      const message = error.message || "Attendance action failed.";
      if (isDialog) setFormError(message);
      else setActionError(message);
      onNotify?.(message, "error");
    } finally {
      busyRef.current = false; setBusy("");
    }
  }

  function submitCorrection(event) {
    event.preventDefault(); setFormError("");
    const form = correctionForm;
    const needsOriginal = form.correction_type.startsWith("adjust_");
    if (form.reason.trim().length < 10) {
      setFormError("Enter a reason of at least 10 characters."); return;
    }
    if (needsOriginal && !/^(?:[0-9a-f]{24}|ATT_[0-9]{3,19})$/i.test(form.original_event_id.trim())) {
      setFormError("Select or enter a valid original attendance event ID."); return;
    }
    // The form explicitly asks for IST. The server validates against the organization's timezone.
    const time = Date.parse(form.proposed_event_time + "+05:30");
    if (!form.attendance_date || !Number.isFinite(time) || dayKey(time) !== form.attendance_date) {
      setFormError("Choose a proposed time on the attendance date (IST)."); return;
    }
    runAction("request", () => createAttendanceCorrection({
      correction_type: form.correction_type, attendance_date: form.attendance_date,
      original_event_id: needsOriginal ? form.original_event_id.trim() : null,
      proposed_event_time: new Date(time).toISOString(), reason: form.reason.trim(),
    }), "Correction request submitted.");
  }

  function submitReview(event) {
    event.preventDefault();
    if (reason.trim().length < 5) { setFormError("Enter at least 5 characters for the review reason."); return; }
    const approve = dialog.kind === "approve";
    const request = approve ? approveAttendanceCorrection : rejectAttendanceCorrection;
    runAction(dialog.kind, () => request(getRecordId(dialog.row), reason.trim()),
      approve ? "Correction approved." : "Correction rejected.");
  }

  const query = search.trim().toLowerCase();
  const rows = data.records.filter((row) => {
    if (activeTab === "corrections") {
      if (correctionStatus !== "all" && row.status !== correctionStatus) return false;
      if (dateFilter && row.attendance_date !== dateFilter) return false;
    } else {
      if (eventFilter !== "all" && row.event_type !== eventFilter) return false;
      if (dateFilter && dayKey(row.event_time) !== dateFilter) return false;
    }
    if (activeTab !== "my" && employeeFilter !== "all" && row.employee_id !== employeeFilter) return false;
    return !query || [
      employeeLabel(employeeMap.get(row.employee_id), row.employee_id),
      row.event_type, row.correction_type, row.status, row.reason,
      row.source, row.session_id, row.id,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
  });
  const safePage = Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  const employeeColumn = { key: "employee_id", label: "Employee", render: (row) => employeeLabel(employeeMap.get(row.employee_id), row.employee_id) };
  const attendanceColumns = [
    employeeColumn,
    { key: "event_type", label: "Event", render: (row) => <StatusBadge status={row.event_type} /> },
    { key: "event_time", label: "Event time (IST)", render: (row) => dateTime(row.event_time) },
    { key: "source", label: "Source" },
    { key: "session_id", label: "Session ID", render: (row) => row.session_id ? row.session_id.slice(0, 10) + "…" : "—" },
    { key: "actions", label: "Actions", render: (row) =>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDialog("event", row)}>View</button> },
  ];
  const correctionColumns = [
    employeeColumn,
    { key: "correction_type", label: "Type", render: (row) => row.correction_type?.replaceAll("_", " ") },
    { key: "attendance_date", label: "Date" },
    { key: "proposed_event_time", label: "Proposed time (IST)", render: (row) => dateTime(row.proposed_event_time) },
    { key: "reason", label: "Request reason", render: (row) => <span title={row.reason || ""} style={{
      display: "block", maxWidth: 240, minWidth: 120, overflowWrap: "anywhere", whiteSpace: "pre-wrap",
    }}>{row.reason || "—"}</span> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "actions", label: "Actions", render: (row) => (
      <div className="table-actions">
        <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => openDialog("correction", row)}>View</button>
        {canReview && row.status === "pending" && <>
          <button type="button" className="btn btn-success btn-sm" disabled={Boolean(busy)} onClick={() => openDialog("approve", row)}>Approve</button>
          <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(busy)} onClick={() => openDialog("reject", row)}>Reject</button>
        </>}
        {canReview && row.status === "approved" &&
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => openDialog("apply", row)}>Apply</button>}
      </div>
    ) },
  ];

  return (
    <div className="page-section" style={{ minWidth: 0 }}>
      <header className="page-header">
        <div><h1>Attendance</h1>
          <p className="page-subtitle">Track attendance events, review corrections and report working hours.</p></div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={refresh} disabled={loading || Boolean(busy)}>Refresh</button>
          {canClock && <>
            <button type="button" className="btn btn-success" disabled={Boolean(busy)}
              onClick={() => runAction("in", () => checkIn(), "Checked in successfully.", true, false)}>
              {busy === "in" ? "Checking in..." : "Check in"}
            </button>
            <button type="button" className="btn btn-primary" disabled={Boolean(busy)}
              onClick={() => runAction("out", () => checkOut(), "Checked out successfully.", true, false)}>
              {busy === "out" ? "Checking out..." : "Check out"}
            </button>
          </>}
        </div>
      </header>
      <ErrorMessage message={actionError} onDismiss={() => setActionError("")} />
      <section className="panel-card" style={{ minWidth: 0 }}>
        <div className="tabs-bar" style={{ marginBottom: 20, overflowX: "auto" }} aria-label="Attendance views">
          {tabs.map(([key, label]) =>
            <button type="button" className={`tab-btn ${activeTab === key ? "active" : ""}`} key={key}
              disabled={Boolean(busy)} aria-pressed={activeTab === key} onClick={() => selectTab(key)}>{label}</button>,
          )}
        </div>
        <ErrorMessage message={error} onRetry={refresh} />
        {warning && <p role="status" style={{ color: "var(--amber)", fontSize: 12 }}>{warning}</p>}
        {!error && activeTab === "reports" ? (
          <Report sessions={data.sessions} employees={data.employees} employeeMap={employeeMap} loading={loading} />
        ) : !error && activeTab === "my" && !user?.employee_id ? (
          <div className="empty-state"><h3>No linked employee profile</h3>
            <p>Personal attendance is available only when your login is linked to an employee record.</p></div>
        ) : !error ? (
          <>
            <div className="toolbar" style={{ marginBottom: 16, alignItems: "flex-end" }}>
              <SearchBar value={search} onChange={(value) => updateFilter(setSearch, value)}
                placeholder="Search employee, event or session..." />
              <label style={LABEL_STYLE}>Date (IST)
                <input type="date" className="filter-input" style={INPUT_STYLE} value={dateFilter}
                  onChange={(event) => updateFilter(setDateFilter, event.target.value)} />
              </label>
              {activeTab !== "my" && <SelectFilter label="Employee" value={employeeFilter} options={employeeOptions}
                onChange={(value) => updateFilter(setEmployeeFilter, value)} />}
              {activeTab === "corrections"
                ? <SelectFilter label="Status" value={correctionStatus} options={CORRECTION_STATUS}
                    onChange={(value) => updateFilter(setCorrectionStatus, value)} />
                : <SelectFilter label="Event type" value={eventFilter}
                    options={[["all", "All events"], ["check_in", "Check in"], ["check_out", "Check out"]]}
                    onChange={(value) => updateFilter(setEventFilter, value)} />}
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Clear filters</button>
              {activeTab === "corrections" && canRequest && <button type="button" className="btn btn-primary btn-sm"
                disabled={Boolean(busy)} onClick={() => openDialog("request")}>Request correction</button>}
            </div>
            <DataTable columns={activeTab === "corrections" ? correctionColumns : attendanceColumns}
              rows={rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)} loading={loading}
              emptyTitle={activeTab === "corrections" ? "No correction requests found" : "No attendance records found"}
              emptyDescription="Try changing the search or filters." />
            {!loading && <Pagination page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />}
          </>
        ) : null}
      </section>

      {(dialog?.kind === "event" || dialog?.kind === "correction") &&
        <Details row={dialog.row} employeeMap={employeeMap} close={closeDialog} correction={dialog.kind === "correction"} />}

      {dialog?.kind === "request" && (
        <Modal isOpen title="Request attendance correction" onClose={closeDialog} size="lg"
          footer={<>
            <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={closeDialog}>Cancel</button>
            <button type="submit" form="attendance-correction-form" className="btn btn-primary" disabled={Boolean(busy)}>
              {busy ? "Submitting..." : "Submit request"}
            </button>
          </>}>
          <ErrorMessage message={formError} />
          <form id="attendance-correction-form" className="form-grid" onSubmit={submitCorrection}>
            <div className="form-field"><label htmlFor="corr-type">Correction type</label>
              <select id="corr-type" value={correctionForm.correction_type} disabled={Boolean(busy)} onChange={(event) =>
                setCorrectionForm((current) => ({ ...current, correction_type: event.target.value, original_event_id: "" }))}>
                {CORRECTION_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select></div>
            <div className="form-field"><label htmlFor="corr-date">Attendance date (IST)</label>
              <input id="corr-date" type="date" required disabled={Boolean(busy)} value={correctionForm.attendance_date}
                onChange={(event) => setCorrectionForm((current) => ({ ...current, attendance_date: event.target.value }))} /></div>
            <div className="form-field"><label htmlFor="corr-time">Proposed time (IST)</label>
              <input id="corr-time" type="datetime-local" required disabled={Boolean(busy)} value={correctionForm.proposed_event_time}
                onChange={(event) => setCorrectionForm((current) => ({ ...current, proposed_event_time: event.target.value }))} /></div>
            {correctionForm.correction_type.startsWith("adjust_") &&
              <div className="form-field"><label htmlFor="corr-original">Original event ID</label>
                <input id="corr-original" type="text" required minLength={7} maxLength={24} disabled={Boolean(busy)}
                  placeholder="Copy event ID from My history → View" value={correctionForm.original_event_id}
                  onChange={(event) => setCorrectionForm((current) => ({ ...current, original_event_id: event.target.value }))} /></div>}
            <div className="form-field full-width"><label htmlFor="corr-reason">Reason (10–500 characters)</label>
              <textarea id="corr-reason" required rows={4} minLength={10} maxLength={500} disabled={Boolean(busy)}
                value={correctionForm.reason} onChange={(event) =>
                setCorrectionForm((current) => ({ ...current, reason: event.target.value }))} /></div>
          </form>
        </Modal>
      )}

      {["approve", "reject"].includes(dialog?.kind) && (
        <Modal isOpen title={dialog.kind === "approve" ? "Approve correction" : "Reject correction"} onClose={closeDialog}
          footer={<>
            <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={closeDialog}>Cancel</button>
            <button type="submit" form="attendance-review-form" disabled={Boolean(busy)}
              className={`btn btn-${dialog.kind === "approve" ? "success" : "danger"}`}>
              {busy ? "Submitting..." : dialog.kind === "approve" ? "Approve" : "Reject"}
            </button>
          </>}>
          <p style={{ color: "var(--text-muted)" }}>
            {employeeLabel(employeeMap.get(dialog.row.employee_id), dialog.row.employee_id)} · {dialog.row.attendance_date}
          </p>
          <p>Proposed time: {dateTime(dialog.row.proposed_event_time)}</p>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>Request reason: {dialog.row.reason || "—"}</p>
          <ErrorMessage message={formError} />
          <form id="attendance-review-form" onSubmit={submitReview}>
            <div className="form-field"><label htmlFor="review-reason">Review reason (5–500 characters)</label>
              <textarea id="review-reason" minLength={5} maxLength={500} required rows={4} disabled={Boolean(busy)}
                value={reason} onChange={(event) => setReason(event.target.value)} /></div>
          </form>
        </Modal>
      )}

      {dialog?.kind === "apply" && (
        <Modal isOpen title="Apply approved correction" size="sm" onClose={closeDialog} footer={<>
          <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={closeDialog}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() =>
            runAction("apply", () => applyAttendanceCorrection(getRecordId(dialog.row)), "Correction applied.", true)}>
            {busy ? "Applying..." : "Apply correction"}
          </button>
        </>}>
          <ErrorMessage message={formError} />
          <p>This updates the effective attendance record for {employeeLabel(employeeMap.get(dialog.row.employee_id), dialog.row.employee_id)} on {dialog.row.attendance_date}.</p>
          <p>Proposed time: {dateTime(dialog.row.proposed_event_time)}</p>
          <p style={{ color: "var(--text-muted)" }}>Proceed only after verifying the approved change.</p>
        </Modal>
      )}
    </div>
  );
}

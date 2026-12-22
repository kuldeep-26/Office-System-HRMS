import { useEffect, useState } from "react";

import {
  Users,
  CircleCheck,
  Clock,
  Timer,
  CalendarDays,
  Download,
  Search,
  RefreshCw,
  X,
} from "lucide-react";

import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import ErrorMessage from "../../components/common/ErrorMessage";

import {
  getAttendanceReport,
} from "../../services/attendanceReportService";

import {
  attendanceDay,
  formatAttendanceDateTime,
  formatWorkingHours,
  getMonthDays,
  exportAttendanceCSV,
} from "../../utils/attendanceUtils";

import "./attendance.css";

const EMPTY_REPORT = {
  employees: [],
  sessions: [],
};

const PAGE_SIZE = 10;

function AttendanceStat({
  icon: Icon,
  label,
  value,
  color,
}) {
  return (
    <article className="at-stat">
      <div className={`at-stat-icon ${color}`}>
        <Icon size={21} />
      </div>

      <span>{label}</span>

      <strong>{value}</strong>
    </article>
  );
}

function SessionStatus({ status }) {
  const names = {
    completed: "Completed",
    incomplete: "Incomplete",
    invalid: "Needs review",
  };

  return (
    <span className={`at-status ${status}`}>
      <i />
      {names[status] || status}
    </span>
  );
}

function AttendanceCalendar({
  month,
  sessions,
  selectedDate,
  onSelectDate,
}) {
  const days = getMonthDays(month);

  const summary = new Map();

  for (const session of sessions) {
    if (!summary.has(session.date)) {
      summary.set(session.date, {
        count: 0,
        incomplete: 0,
      });
    }

    const day = summary.get(session.date);

    day.count++;

    if (session.status !== "completed") {
      day.incomplete++;
    }
  }

  const monthTitle = new Date(
    `${month}-01T00:00:00Z`,
  ).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <article className="at-panel">
      <div className="at-panel-header">
        <div className="at-heading">
          <CalendarDays size={21} />

          <div>
            <h2>Attendance calendar</h2>
            <p>{monthTitle}</p>
          </div>
        </div>

        {selectedDate && (
          <button
            type="button"
            className="at-text-button"
            onClick={() => onSelectDate("")}
          >
            <X size={15} />
            Clear day
          </button>
        )}
      </div>

      <div className="at-calendar">
        {[
          "Mon",
          "Tue",
          "Wed",
          "Thu",
          "Fri",
          "Sat",
          "Sun",
        ].map((day) => (
          <span
            key={day}
            className="at-weekday"
          >
            {day}
          </span>
        ))}

        {days.map((day) => {
          if (!day.date) {
            return (
              <div
                key={day.key}
                className="at-day-empty"
              />
            );
          }

          const result = summary.get(day.date);

          const status = !result
            ? "no-record"
            : result.incomplete
              ? "incomplete"
              : "completed";

          const count = result?.count || 0;

          return (
            <button
              key={day.key}
              type="button"
              className={
                `at-calendar-day ${status} ${
                  selectedDate === day.date
                    ? "selected"
                    : ""
                }`
              }
              aria-label={
                `${day.date}: ${count} sessions`
              }
              aria-pressed={
                selectedDate === day.date
              }
              onClick={() =>
                onSelectDate(
                  selectedDate === day.date
                    ? ""
                    : day.date,
                )
              }
            >
              <strong>{day.day}</strong>

              <span>
                {count
                  ? `${count} session${count === 1 ? "" : "s"}`
                  : "—"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="at-calendar-legend">
        <span>
          <i className="completed" />
          Completed
        </span>

        <span>
          <i className="incomplete" />
          Needs attention
        </span>

        <span>
          <i className="no-record" />
          No recorded session
        </span>
      </div>
    </article>
  );
}

export default function AttendanceReports({
  refreshKey = 0,
}) {
  const [retry, setRetry] = useState(0);
  const [snapshot, setSnapshot] = useState(null);

  const [month, setMonth] = useState(() =>
    attendanceDay(Date.now()).slice(0, 7),
  );

  const [employeeId, setEmployeeId] =
    useState("all");

  const [status, setStatus] = useState("all");
  const [selectedDate, setSelectedDate] =
    useState("");

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();

    getAttendanceReport(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setSnapshot({
            refreshKey,
            retry,
            data,
            error: "",
          });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setSnapshot({
            refreshKey,
            retry,
            data: EMPTY_REPORT,
            error:
              error.message ||
              "Unable to load attendance report.",
          });
        }
      });

    return () => controller.abort();
  }, [refreshKey, retry]);

  const loading =
    !snapshot ||
    snapshot.refreshKey !== refreshKey ||
    snapshot.retry !== retry;

  const error = loading ? "" : snapshot.error;

  const data = loading
    ? EMPTY_REPORT
    : snapshot.data;

  const employeeMap = new Map(
    data.employees.map((employee) => [
      employee.id || employee._id,
      employee,
    ]),
  );

  const query = search.trim().toLowerCase();

  const monthlySessions = data.sessions.filter(
    (session) => {
      if (!session.date.startsWith(month)) {
        return false;
      }

      if (
        employeeId !== "all" &&
        session.employee_id !== employeeId
      ) {
        return false;
      }

      if (!query) return true;

      const employee = employeeMap.get(
        session.employee_id,
      );

      return [
        employee?.full_name,
        employee?.employee_code,
      ]
        .filter(Boolean)
        .some((value) =>
          value.toLowerCase().includes(query),
        );
    },
  );

  const filteredSessions =
    monthlySessions.filter((session) => {
      if (
        selectedDate &&
        session.date !== selectedDate
      ) {
        return false;
      }

      if (
        status !== "all" &&
        session.status !== status
      ) {
        return false;
      }

      return true;
    });

  const employeesCheckedIn = new Set(
    filteredSessions
      .filter((session) => session.check_in)
      .map((session) => session.employee_id),
  ).size;

  const completedSessions =
    filteredSessions.filter(
      (session) =>
        session.status === "completed",
    ).length;

  const incompleteSessions =
    filteredSessions.length -
    completedSessions;

  const workingMinutes =
    filteredSessions.reduce(
      (total, session) =>
        total + (session.working_minutes || 0),
      0,
    );

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredSessions.length / PAGE_SIZE,
    ),
  );

  const currentPage = Math.min(page, totalPages);

  const visibleSessions =
    filteredSessions.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE,
    );

  function clearFilters() {
    setEmployeeId("all");
    setStatus("all");
    setSearch("");
    setSelectedDate("");
    setPage(1);
  }

  const columns = [
    {
      key: "employee",
      label: "Employee",
      render: (session) => {
        const employee = employeeMap.get(
          session.employee_id,
        );

        return (
          <div className="at-employee-cell">
            <strong>
              {employee?.full_name ||
                employee?.employee_code ||
                "Unknown employee"}
            </strong>

            <span>
              {employee?.employee_code || "—"}
            </span>
          </div>
        );
      },
    },

    {
      key: "date",
      label: "Attendance date",
    },

    {
      key: "check_in",
      label: "Check in",
      render: (session) =>
        formatAttendanceDateTime(
          session.check_in,
        ),
    },

    {
      key: "check_out",
      label: "Check out",
      render: (session) =>
        formatAttendanceDateTime(
          session.check_out,
        ),
    },

    {
      key: "working_minutes",
      label: "Working hours",
      render: (session) => (
        <strong className="at-hours">
          {formatWorkingHours(
            session.working_minutes,
          )}
        </strong>
      ),
    },

    {
      key: "status",
      label: "Status",
      render: (session) => (
        <SessionStatus
          status={session.status}
        />
      ),
    },
  ];

  return (
    <section className="at-report">
      <div className="at-report-header">
        <div>
          <h2>Attendance reports</h2>

          <p>
            Monthly attendance records and
            completed working hours.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() =>
              setRetry((previous) => previous + 1)
            }
          >
            <RefreshCw size={16} />
            Refresh report
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={
              loading ||
              Boolean(error) ||
              filteredSessions.length === 0
            }
            onClick={() =>
              exportAttendanceCSV(
                filteredSessions,
                employeeMap,
                month,
              )
            }
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      <div className="at-stats">
        <AttendanceStat
          icon={Users}
          label="Employees checked in"
          value={
            loading || error
              ? "—"
              : employeesCheckedIn
          }
          color="indigo"
        />

        <AttendanceStat
          icon={CircleCheck}
          label="Completed sessions"
          value={
            loading || error
              ? "—"
              : completedSessions
          }
          color="green"
        />

        <AttendanceStat
          icon={Clock}
          label="Incomplete / needs review"
          value={
            loading || error
              ? "—"
              : incompleteSessions
          }
          color="amber"
        />

        <AttendanceStat
          icon={Timer}
          label="Recorded working hours"
          value={
            loading || error
              ? "—"
              : formatWorkingHours(workingMinutes)
          }
          color="purple"
        />
      </div>

      <ErrorMessage
        message={error}
        onRetry={() =>
          setRetry((previous) => previous + 1)
        }
      />

      {!error && (
        <>
          <div className="at-filters">
            <label>
              <span>Month</span>

              <input
                type="month"
                value={month}
                onChange={(event) => {
                  if (!event.target.value) return;

                  setMonth(event.target.value);
                  setSelectedDate("");
                  setPage(1);
                }}
              />
            </label>

            <label>
              <span>Employee</span>

              <select
                value={employeeId}
                onChange={(event) => {
                  setEmployeeId(event.target.value);
                  setSelectedDate("");
                  setPage(1);
                }}
              >
                <option value="all">
                  All employees
                </option>

                {data.employees.map((employee) => (
                  <option
                    key={employee.id || employee._id}
                    value={
                      employee.id || employee._id
                    }
                  >
                    {employee.full_name
                      ? `${employee.full_name} (${employee.employee_code})`
                      : employee.employee_code}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Session status</span>

              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">
                  All statuses
                </option>

                <option value="completed">
                  Completed
                </option>

                <option value="incomplete">
                  Incomplete
                </option>

                <option value="invalid">
                  Needs review
                </option>
              </select>
            </label>

            <label>
              <span>Search employee</span>

              <div className="at-search">
                <Search size={16} />

                <input
                  type="search"
                  placeholder="Name or code"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </label>

            <button
              type="button"
              className="at-text-button"
              onClick={clearFilters}
            >
              Clear filters
            </button>
          </div>

          {!loading && (
            <AttendanceCalendar
              month={month}
              sessions={monthlySessions}
              selectedDate={selectedDate}
              onSelectDate={(date) => {
                setSelectedDate(date);
                setPage(1);
              }}
            />
          )}

          <article className="at-panel">
            <div className="at-panel-header">
              <div>
                <h2>Attendance sessions</h2>

                <p>
                  {selectedDate ||
                    "Selected month"}
                  {" · "}
                  {filteredSessions.length} sessions
                </p>
              </div>

              <span className="at-timezone">
                IST
              </span>
            </div>

            <DataTable
              columns={columns}
              rows={visibleSessions}
              loading={loading}
              emptyTitle="No attendance sessions"
              emptyDescription={
                "No records match the selected filters."
              }
            />

            {!loading && (
              <Pagination
                page={currentPage}
                pageSize={PAGE_SIZE}
                total={filteredSessions.length}
                onPageChange={setPage}
              />
            )}
          </article>
        </>
      )}
    </section>
  );
}
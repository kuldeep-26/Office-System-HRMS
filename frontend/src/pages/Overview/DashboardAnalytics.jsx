import { useEffect, useState } from "react";

import {
  Users,
  ChartNoAxesCombined,
  Building2,
  Activity,
  LogIn,
  LogOut,
  CalendarDays,
  ArrowUpRight,
  AlertCircle,
} from "lucide-react";

import {
  getDashboardAnalytics,
  buildAttendanceTrend,
  buildDepartmentDistribution,
  timestamp,
} from "../../services/analyticsService";

import "./analytics.css";

const COLORS = [
  "#6366f1",
  "#14b8a6",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#0ea5e9",
];

function PanelMessage({ loading, error, children }) {
  return (
    <div
      className={`an-message ${error ? "an-error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {error && <AlertCircle size={20} />}

      <span>
        {loading
          ? "Loading records..."
          : error || children}
      </span>
    </div>
  );
}

function PanelHeader({
  icon: Icon,
  title,
  description,
  children,
}) {
  return (
    <div className="an-panel-header">
      <div className="an-heading">
        <div className="an-heading-icon">
          <Icon size={19} />
        </div>

        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>

      {children}
    </div>
  );
}

function formatDate(date) {
  return new Date(`${date}T00:00:00Z`)
    .toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
}

function formatActivityTime(value) {
  const time = timestamp(value);

  if (!Number.isFinite(time)) return "—";

  return new Date(time).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function AttendanceChart({ data, now }) {
  const [period, setPeriod] = useState(7);

  const trend = buildAttendanceTrend(
    data,
    period,
    now,
  );

  const total = trend.reduce(
    (sum, item) => sum + item.count,
    0,
  );

  const average = (total / period).toFixed(1);

  const highest = Math.max(
    0,
    ...trend.map((item) => item.count),
  );

  const scale = Math.max(highest, 1);

  return (
    <>
      <div className="an-chart-toolbar">
        <div className="an-chart-summary">
          <div>
            <span>Daily average</span>
            <strong>{average}</strong>
          </div>

          <div>
            <span>Highest attendance</span>
            <strong>{highest}</strong>
          </div>
        </div>

        <div
          className="an-period-switch"
          aria-label="Attendance date range"
        >
          {[7, 14, 30].map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={period === days}
              className={
                period === days ? "active" : ""
              }
              onClick={() => setPeriod(days)}
            >
              {days}D
            </button>
          ))}
        </div>
      </div>

      <div className="an-chart-scroll">
        <div
          className="an-chart"
          style={{
            gridTemplateColumns:
              `repeat(${period}, minmax(42px, 1fr))`,
          }}
        >
          {trend.map((item) => (
            <div
              className="an-bar-column"
              key={item.date}
            >
              <div className="an-bar-area">
                <div
                  className="an-bar"
                  style={{
                    height: item.count
                      ? `${item.count / scale * 100}%`
                      : "3px",
                  }}
                  tabIndex={0}
                  aria-label={
                    `${formatDate(item.date)}: ` +
                    `${item.count} employees checked in`
                  }
                >
                  <span className="an-bar-tooltip">
                    {item.count} checked in
                  </span>

                  <span className="an-bar-value">
                    {item.count}
                  </span>
                </div>
              </div>

              <span className="an-bar-label">
                {formatDate(item.date)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="an-chart-footer">
        <span className="an-legend-dot" />

        Unique employees checked in per day · IST
      </div>
    </>
  );
}

function WorkforceChart({ employees }) {
  const total = employees.length;

  const active = employees.filter(
    (employee) => employee.status === "active",
  ).length;

  const inactive = employees.filter(
    (employee) => employee.status === "inactive",
  ).length;

  const other = total - active - inactive;

  const activePercent =
    total ? active / total * 100 : 0;

  const inactiveEnd =
    total ? (active + inactive) / total * 100 : 0;

  const background = total
    ? `conic-gradient(
        #14b8a6 0% ${activePercent}%,
        #94a3b8 ${activePercent}% ${inactiveEnd}%,
        #f59e0b ${inactiveEnd}% 100%
      )`
    : "var(--an-track)";

  return (
    <div className="an-workforce">
      <div
        className="an-donut"
        style={{ background }}
        role="img"
        aria-label={
          `${total} employees: ${active} active, ` +
          `${inactive} inactive, ${other} other`
        }
      >
        <div className="an-donut-center">
          <strong>{total}</strong>
          <span>Employees</span>
        </div>
      </div>

      <div className="an-workforce-legend">
        <div>
          <span>
            <i style={{ background: "#14b8a6" }} />
            Active employees
          </span>

          <strong>{active}</strong>
        </div>

        <div>
          <span>
            <i style={{ background: "#94a3b8" }} />
            Inactive employees
          </span>

          <strong>{inactive}</strong>
        </div>

        {other > 0 && (
          <div>
            <span>
              <i style={{ background: "#f59e0b" }} />
              Other
            </span>
            <strong>{other}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

function DepartmentChart({
  employees,
  departments,
}) {
  const distribution =
    buildDepartmentDistribution(
      employees,
      departments,
    );

  const total = employees.length;

  if (!distribution.length) {
    return (
      <PanelMessage>
        No departments found.
      </PanelMessage>
    );
  }

  return (
    <div className="an-department-list">
      {distribution.map((department, index) => {
        const percentage = total
          ? Math.round(
              department.count / total * 100,
            )
          : 0;

        return (
          <div
            key={department.id}
            className="an-department-item"
          >
            <div className="an-department-label">
              <div>
                <span
                  className="an-department-dot"
                  style={{
                    background:
                      COLORS[index % COLORS.length],
                  }}
                />

                <strong>{department.name}</strong>
              </div>

              <span>
                {department.count} · {percentage}%
              </span>
            </div>

            <div className="an-progress">
              <div
                style={{
                  width: `${percentage}%`,
                  background:
                    COLORS[index % COLORS.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecentActivity({
  attendance,
  leaves,
  employees,
}) {
  const employeeNames = new Map(
    employees.map((employee) => [
        employee.id,
        employee.full_name ||
        employee.employee_code ||
        "Employee",
    ]),
    );

  const records = [
    ...attendance.map((record) => ({
      id: `attendance-${record.id}`,
      employeeId: record.employee_id,
      type: record.event_type,
      date: record.event_time,
      title:
        record.event_type === "check_in"
          ? "Employee checked in"
          : "Employee checked out",
    })),

    ...leaves.map((record) => ({
      id: `leave-${record.id}`,
      employeeId: record.employee_id,
      type: "leave",
      date: record.created_at,
      title: "Leave request submitted",
      status: record.status,
    })),
  ]
    .filter((item) =>
      Number.isFinite(timestamp(item.date)),
    )
    .sort(
      (a, b) =>
        timestamp(b.date) - timestamp(a.date),
    )
    .slice(0, 6);

  if (!records.length) {
    return (
      <PanelMessage>
        No recent activity found.
      </PanelMessage>
    );
  }

  return (
    <div className="an-activity-list">
      {records.map((record) => {
        const Icon =
          record.type === "leave"
            ? CalendarDays
            : record.type === "check_in"
              ? LogIn
              : LogOut;

        return (
          <div
            className="an-activity-item"
            key={record.id}
          >
            <div
              className={
                `an-activity-icon ${record.type}`
              }
            >
              <Icon size={18} />
            </div>

            <div className="an-activity-content">
              <strong>{record.title}</strong>

              <span>
                {employeeNames.get(record.employeeId) ||
                  "Employee"}

                {record.status
                  ? ` · ${record.status}`
                  : ""}
              </span>
            </div>

            <time>
              {formatActivityTime(record.date)}
            </time>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardAnalytics({
  refreshKey = 0,
  onNavigate,
}) {
  const [snapshot, setSnapshot] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    getDashboardAnalytics(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setSnapshot({
            refreshKey,
            result,
          });
        }
      });

    return () => controller.abort();
  }, [refreshKey]);

  const loading =
    !snapshot ||
    snapshot.refreshKey !== refreshKey;

  const data = loading ? null : snapshot.result;

  const attendance = data?.attendance.data || [];
  const employees = data?.employees.data || [];
  const departments = data?.departments.data || [];
  const leaves = data?.leaves.data || [];

  const departmentError =
    data?.employees.error ||
    data?.departments.error;

  const activityError =
    data?.attendance.error &&
    data?.leaves.error
      ? "Unable to load recent activity."
      : null;

  const partialActivity =
    data?.attendance.error ||
    data?.leaves.error;

  return (
    <section className="an-dashboard">
      <div className="an-top-grid">
        <article className="an-panel">
          <PanelHeader
            icon={ChartNoAxesCombined}
            title="Attendance trends"
            description="Daily employee check-ins"
          />

          {loading || data?.attendance.error ? (
            <PanelMessage
              loading={loading}
              error={data?.attendance.error}
            />
          ) : (
            <AttendanceChart
              data={attendance}
              now={data.now}
            />
          )}
        </article>

        <article className="an-panel">
          <PanelHeader
            icon={Users}
            title="Workforce"
            description="Employee status distribution"
          />

          {loading || data?.employees.error ? (
            <PanelMessage
              loading={loading}
              error={data?.employees.error}
            />
          ) : (
            <WorkforceChart
              employees={employees}
            />
          )}
        </article>
      </div>

      <div className="an-bottom-grid">
        <article className="an-panel">
          <PanelHeader
            icon={Building2}
            title="Departments"
            description="Workforce distribution"
          >
            {onNavigate && (
              <button
                type="button"
                className="an-link"
                onClick={() =>
                  onNavigate("Departments")
                }
              >
                View all
                <ArrowUpRight size={15} />
              </button>
            )}
          </PanelHeader>

          {loading || departmentError ? (
            <PanelMessage
              loading={loading}
              error={departmentError}
            />
          ) : (
            <DepartmentChart
              employees={employees}
              departments={departments}
            />
          )}
        </article>

        <article className="an-panel">
          <PanelHeader
            icon={Activity}
            title="Recent activity"
            description="Attendance and leave updates"
          />

          {loading || activityError ? (
            <PanelMessage
              loading={loading}
              error={activityError}
            />
          ) : (
            <>
              {partialActivity && (
                <p className="an-warning">
                  Some activity records could not
                  be loaded.
                </p>
              )}

              <RecentActivity
                attendance={attendance}
                leaves={leaves}
                employees={employees}
              />
            </>
          )}
        </article>
      </div>
    </section>
  );
}
import { useState } from "react";
import DashboardAnalytics from "./DashboardAnalytics";
import {
  Users,
  Clock3,
  CalendarDays,
  ListChecks,
  Wallet,
  FolderKanban,
  Files,
  ArrowUpRight,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

const cards = [
  {
    key: "employees",
    title: "Total employees",
    section: "Employees",
    icon: Users,
    tone: "blue",
    description: "Employee records",
  },
  {
    key: "attendance",
    title: "Checked in today",
    section: "Attendance",
    icon: Clock3,
    tone: "green",
    description: "Today's attendance",
  },
  {
    key: "leave",
    title: "Pending leave",
    section: "Leave",
    icon: CalendarDays,
    tone: "amber",
    description: "Awaiting review",
  },
  {
    key: "tasks",
    title: "Open tasks",
    section: "Tasks",
    icon: ListChecks,
    tone: "purple",
    description: "Active work items",
  },
];

const shortcuts = [
  {
    section: "Employees",
    description: "Manage employee records",
    icon: Users,
  },
  {
    section: "Attendance",
    description: "Review daily attendance",
    icon: Clock3,
  },
  {
    section: "Leave",
    description: "Review leave requests",
    icon: CalendarDays,
  },
  {
    section: "Payroll",
    description: "Manage salary and payroll",
    icon: Wallet,
  },
  {
    section: "Projects",
    description: "View ongoing projects",
    icon: FolderKanban,
  },
  {
    section: "Documents",
    description: "Manage employee documents",
    icon: Files,
  },
];

export default function Overview({
  metrics,
  isRefreshing,
  refreshFeedback,
  onRefresh,
  onDismissFeedback,
  onNavigate,
}) {
  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const [analyticsVersion, setAnalyticsVersion] =
    useState(0);

  function handleDashboardRefresh() {
    onRefresh({ manual: true });

    setAnalyticsVersion(
      (previous) => previous + 1,
    );
  }

  return (
    <div className="page-section overview-page">
      <div className="page-header overview-heading">
        <div>
          <p className="overview-date">{today}</p>

          <h1>Organization overview</h1>

          <p className="page-subtitle">
            Manage your workforce and daily operations.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary refresh-button"
          onClick={handleDashboardRefresh}
          disabled={isRefreshing}
        >
          <RefreshCw
            size={16}
            className={isRefreshing ? "rotating" : ""}
          />

          {isRefreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {refreshFeedback && (
        <div
          className={`alert-banner ${refreshFeedback.type}`}
          role="status"
        >
          <span>{refreshFeedback.text}</span>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onDismissFeedback}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="dashboard-cards">
        {cards.map(({ icon: Icon, ...card }) => {
          const metric = metrics?.[card.key];

          return (
            <button
              type="button"
              key={card.key}
              className="dashboard-card metric-card"
              onClick={() => onNavigate(card.section)}
            >
              <div className="dashboard-card-top">
                <span className={`metric-icon ${card.tone}`}>
                  <Icon size={20} strokeWidth={1.9} />
                </span>

                <ArrowUpRight
                  size={17}
                  className="metric-arrow"
                  aria-hidden="true"
                />
              </div>

              <span className="metric-title">
                {card.title}
              </span>

              <strong>
                {metric?.loading
                  ? "…"
                  : metric?.error
                    ? "—"
                    : (metric?.total ?? "—")}
              </strong>

              <p
                className={
                  metric?.error ? "card-error-text" : ""
                }
              >
                {metric?.error || card.description}
              </p>
            </button>
          );
        })}
      </div>

      <DashboardAnalytics
        refreshKey={analyticsVersion}
        onNavigate={onNavigate}
      />

      <section className="panel-card quick-access-panel">
        <h2 className="section-title">
          Quick access
        </h2>

        <div className="quick-grid">
          {shortcuts.map(
            ({ section, description, icon: Icon }) => (
              <button
                key={section}
                type="button"
                className="quick-link"
                onClick={() => onNavigate(section)}
              >
                <div className="quick-icon">
                  <Icon size={20} strokeWidth={1.8} />
                </div>

                <div className="quick-content">
                  <strong>{section}</strong>
                  <small>{description}</small>
                </div>

                <ChevronRight
                  size={17}
                  className="quick-chevron"
                  aria-hidden="true"
                />
              </button>
            )
          )}
        </div>
      </section>
    </div>
  );
}
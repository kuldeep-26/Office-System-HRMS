function Overview({
  metrics,
  isRefreshing,
  refreshFeedback,
  onRefresh,
  onDismissFeedback,
  onNavigate,
}) {
  const cards = [
    {
      key: "employees",
      title: "Employees",
      section: "Employees",
      description: "Total employee records in your organization.",
    },
    {
      key: "attendance",
      title: "Attendance",
      section: "Attendance",
      description: "Employees checked in today.",
    },
    {
      key: "leave",
      title: "Leave requests",
      section: "Leave",
      description: "Pending leave requests.",
    },
    {
      key: "tasks",
      title: "Tasks",
      section: "Tasks",
      description: "Open tasks in your organization.",
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Welcome to Office HRMS</h1>
          <p className="dashboard-description">
            Your organization’s people and operations workspace.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onRefresh({ manual: true })}
            disabled={isRefreshing}
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {refreshFeedback && (
        <div className={`alert-banner ${refreshFeedback.type}`} role="status">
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
        {cards.map((card) => {
          const metric = metrics[card.key];
          return (
            <article key={card.key} className="dashboard-card">
              <div className="dashboard-card-top">
                <span>{card.title}</span>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate(card.section)}
                  >
                    Open
                  </button>
                )}
              </div>

              <strong>
                {metric.loading
                  ? "Loading..."
                  : metric.error
                    ? "—"
                    : (metric.total ?? "—")}
              </strong>

              <p className={metric.error ? "card-error-text" : undefined}>
                {metric.error || card.description}
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default Overview;

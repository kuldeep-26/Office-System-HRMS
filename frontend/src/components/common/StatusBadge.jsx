const STATUS_VARIANTS = {
  active: "success",
  approved: "success",
  applied: "success",
  check_in: "success",
  completed: "success",
  done: "success",
  present: "success",
  paid: "success",
  processed: "success",
  finalized: "success",
  pending: "warning",
  pending_approval: "warning",
  in_progress: "info",
  "in-progress": "info",
  check_out: "info",
  unread: "info",
  on_hold: "warning",
  half_day: "warning",
  late: "warning",
  draft: "neutral",
  read: "neutral",
  todo: "neutral",
  planned: "neutral",
  inactive: "neutral",
  cancelled: "neutral",
  archived: "neutral",
  rejected: "danger",
  absent: "danger",
  terminated: "danger",
  high: "danger",
  urgent: "danger",
  medium: "warning",
  low: "info",
};

function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase();
  const variant = STATUS_VARIANTS[normalized] || "neutral";
  const label = normalized.replaceAll("_", " ");

  return <span className={`status-badge ${variant}`}>{label}</span>;
}

export default StatusBadge;

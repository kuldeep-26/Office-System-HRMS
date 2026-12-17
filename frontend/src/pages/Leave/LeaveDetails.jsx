import Modal from "../../components/common/Modal";
import StatusBadge from "../../components/common/StatusBadge";
import { formatDate, formatDateTime } from "../../utils/formatters";

function LeaveDetails({
  isOpen,
  request,
  leaveTypeMap,
  onClose,
  onReview,
}) {
  if (!request) return null;

  return (
    <Modal
      isOpen={isOpen}
      title="Leave Request Details"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          {request.status === "pending" && onReview && (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  onClose();
                  onReview(request, "rejected");
                }}
              >
                Reject
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  onClose();
                  onReview(request, "approved");
                }}
              >
                Approve
              </button>
            </>
          )}
        </>
      }
    >
      <div className="detail-grid">
        <div className="detail-item">
          <span className="detail-label">Request ID</span>
          <span className="detail-value">{request.id}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Status</span>
          <span className="detail-value">
            <StatusBadge status={request.status} />
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Leave Type</span>
          <span className="detail-value">
            {leaveTypeMap.get(request.leave_type_id) || request.leave_type_id}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Total Days</span>
          <span className="detail-value">{request.total_days ?? "—"}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Start Date</span>
          <span className="detail-value">{formatDate(request.start_date)}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">End Date</span>
          <span className="detail-value">{formatDate(request.end_date)}</span>
        </div>
        <div className="detail-item full-width">
          <span className="detail-label">Reason</span>
          <span className="detail-value">{request.reason || "—"}</span>
        </div>
        <div className="detail-item full-width">
          <span className="detail-label">Review Comment</span>
          <span className="detail-value">{request.review_comment || "—"}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Reviewed At</span>
          <span className="detail-value">
            {formatDateTime(request.reviewed_at)}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Created At</span>
          <span className="detail-value">
            {formatDateTime(request.created_at)}
          </span>
        </div>
      </div>
    </Modal>
  );
}

export default LeaveDetails;

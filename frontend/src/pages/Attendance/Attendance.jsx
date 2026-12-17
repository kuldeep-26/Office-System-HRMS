import { useCallback, useEffect, useMemo, useState } from "react";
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
  getMyAttendanceHistory,
  getOrganizationAttendance,
  getOrganizationCorrections,
  rejectAttendanceCorrection,
} from "../../services/attendanceService";
import { getEmployees } from "../../services/employeeService";
import {
  formatDateTime,
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Attendance({ onNotify, onAttendanceChanged }) {
  const [activeTab, setActiveTab] = useState("organization");
  const [employees, setEmployees] = useState([]);
  const [orgRecords, setOrgRecords] = useState([]);
  const [myRecords, setMyRecords] = useState([]);
  const [corrections, setCorrections] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [myError, setMyError] = useState("");

  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [eventFilter, setEventFilter] = useState("all");
  const [correctionStatusFilter, setCorrectionStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [clockingAction, setClockingAction] = useState("");
  const [viewingRecord, setViewingRecord] = useState(null);

  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionForm, setCorrectionForm] = useState({
    correction_type: "missing_check_in",
    attendance_date: "",
    original_event_id: "",
    proposed_event_time: "",
    reason: "",
  });
  const [correctionFormError, setCorrectionFormError] = useState("");
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewReason, setReviewReason] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    setMyError("");

    const [empRes, orgRes, myRes, corrRes] = await Promise.allSettled([
      getEmployees({ skip: 0, limit: 100 }),
      getOrganizationAttendance({ skip: 0, limit: 100 }),
      getMyAttendanceHistory({ skip: 0, limit: 100 }),
      getOrganizationCorrections({ skip: 0, limit: 100 }),
    ]);

    if (empRes.status === "fulfilled") {
      setEmployees(normalizeList(empRes.value));
    }

    if (orgRes.status === "fulfilled") {
      setOrgRecords(normalizeList(orgRes.value));
    } else if (activeTab === "organization") {
      setError(orgRes.reason?.message || "Unable to load organization attendance.");
    }

    if (myRes.status === "fulfilled") {
      setMyRecords(normalizeList(myRes.value));
    } else {
      setMyError(myRes.reason?.message || "Unable to load personal attendance.");
    }

    if (corrRes.status === "fulfilled") {
      setCorrections(normalizeList(corrRes.value));
    }

    setLoading(false);
  }, [activeTab]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const filteredAttendance = useMemo(() => {
    const source = activeTab === "my" ? myRecords : orgRecords;
    const q = search.trim().toLowerCase();

    return source.filter((item) => {
      if (employeeFilter !== "all" && item.employee_id !== employeeFilter) {
        return false;
      }
      if (eventFilter !== "all" && item.event_type !== eventFilter) {
        return false;
      }
      if (dateFilter) {
        const eventDate = String(item.event_time || "").slice(0, 10);
        if (eventDate !== dateFilter) return false;
      }
      if (!q) return true;
      const empCode = employeeMap.get(item.employee_id) || item.employee_id || "";
      return [empCode, item.event_type, item.source, item.session_id, item.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [
    activeTab,
    myRecords,
    orgRecords,
    search,
    employeeFilter,
    eventFilter,
    dateFilter,
    employeeMap,
  ]);

  const filteredCorrections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return corrections.filter((item) => {
      if (
        correctionStatusFilter !== "all" &&
        item.status !== correctionStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const empCode = employeeMap.get(item.employee_id) || item.employee_id || "";
      return [empCode, item.correction_type, item.reason, item.status]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [corrections, correctionStatusFilter, search, employeeMap]);

  const activeRows =
    activeTab === "corrections" ? filteredCorrections : filteredAttendance;
  const paginatedRows = useMemo(
    () => paginateItems(activeRows, page, PAGE_SIZE),
    [activeRows, page],
  );

  async function handleCheckIn() {
    setClockingAction("in");
    try {
      await checkIn();
      onNotify?.("Checked in successfully.", "success");
      await loadData();
      onAttendanceChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Check-in failed.", "error");
    } finally {
      setClockingAction("");
    }
  }

  async function handleCheckOut() {
    setClockingAction("out");
    try {
      await checkOut();
      onNotify?.("Checked out successfully.", "success");
      await loadData();
      onAttendanceChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Check-out failed.", "error");
    } finally {
      setClockingAction("");
    }
  }

  async function handleCreateCorrection(event) {
    event.preventDefault();
    setCorrectionFormError("");

    if (correctionForm.reason.trim().length < 10) {
      setCorrectionFormError("Reason must be at least 10 characters.");
      return;
    }

    const needsOriginal =
      correctionForm.correction_type === "adjust_check_in" ||
      correctionForm.correction_type === "adjust_check_out";
    if (needsOriginal && !correctionForm.original_event_id.trim()) {
      setCorrectionFormError(
        "Original event ID is required for adjustment requests.",
      );
      return;
    }

    if (!correctionForm.proposed_event_time) {
      setCorrectionFormError("Proposed event time is required.");
      return;
    }

    const proposedIso = new Date(correctionForm.proposed_event_time).toISOString();

    setSubmittingCorrection(true);
    try {
      await createAttendanceCorrection({
        correction_type: correctionForm.correction_type,
        attendance_date: correctionForm.attendance_date,
        original_event_id: needsOriginal
          ? correctionForm.original_event_id.trim()
          : null,
        proposed_event_time: proposedIso,
        reason: correctionForm.reason.trim(),
      });
      onNotify?.("Correction request submitted.", "success");
      setCorrectionModalOpen(false);
      setCorrectionForm({
        correction_type: "missing_check_in",
        attendance_date: "",
        original_event_id: "",
        proposed_event_time: "",
        reason: "",
      });
      await loadData();
    } catch (err) {
      setCorrectionFormError(
        err.message || "Unable to submit correction request.",
      );
    } finally {
      setSubmittingCorrection(false);
    }
  }

  async function handleReviewSubmit(event) {
    event.preventDefault();
    setReviewError("");
    if (reviewReason.trim().length < 5) {
      setReviewError("Review reason must be at least 5 characters.");
      return;
    }

    setSubmittingReview(true);
    try {
      if (reviewTarget.action === "approve") {
        await approveAttendanceCorrection(
          getRecordId(reviewTarget.item),
          reviewReason.trim(),
        );
        onNotify?.("Correction approved.", "success");
      } else {
        await rejectAttendanceCorrection(
          getRecordId(reviewTarget.item),
          reviewReason.trim(),
        );
        onNotify?.("Correction rejected.", "success");
      }
      setReviewTarget(null);
      setReviewReason("");
      await loadData();
    } catch (err) {
      setReviewError(err.message || "Unable to submit review.");
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleApplyCorrection(item) {
    try {
      await applyAttendanceCorrection(getRecordId(item));
      onNotify?.("Correction applied to attendance.", "success");
      await loadData();
      onAttendanceChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Unable to apply correction.", "error");
    }
  }

  const attendanceColumns = [
    {
      key: "employee_id",
      label: "Employee",
      render: (row) => employeeMap.get(row.employee_id) || row.employee_id,
    },
    {
      key: "event_type",
      label: "Event",
      render: (row) => <StatusBadge status={row.event_type} />,
    },
    {
      key: "event_time",
      label: "Event Time",
      render: (row) => formatDateTime(row.event_time),
    },
    { key: "source", label: "Source" },
    {
      key: "session_id",
      label: "Session ID",
      render: (row) =>
        row.session_id ? `${String(row.session_id).slice(0, 10)}...` : "—",
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setViewingRecord(row)}
        >
          View
        </button>
      ),
    },
  ];

  const correctionColumns = [
    {
      key: "employee_id",
      label: "Employee",
      render: (row) => employeeMap.get(row.employee_id) || row.employee_id,
    },
    {
      key: "correction_type",
      label: "Type",
      render: (row) => String(row.correction_type || "").replaceAll("_", " "),
    },
    { key: "attendance_date", label: "Date" },
    {
      key: "proposed_event_time",
      label: "Proposed Time",
      render: (row) => formatDateTime(row.proposed_event_time),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="table-actions">
          {row.status === "pending" && (
            <>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => {
                  setReviewTarget({ item: row, action: "approve" });
                  setReviewReason("");
                  setReviewError("");
                }}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setReviewTarget({ item: row, action: "reject" });
                  setReviewReason("");
                  setReviewError("");
                }}
              >
                Reject
              </button>
            </>
          )}
          {row.status === "approved" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleApplyCorrection(row)}
            >
              Apply
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Attendance</h1>
          <p className="page-subtitle">
            Track check-ins, check-outs, and attendance correction requests.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadData}
            disabled={loading}
          >
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-success"
            disabled={Boolean(clockingAction)}
            onClick={handleCheckIn}
          >
            {clockingAction === "in" ? "Checking in..." : "Check In"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(clockingAction)}
            onClick={handleCheckOut}
          >
            {clockingAction === "out" ? "Checking out..." : "Check Out"}
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={loadData} />

      <div className="panel-card">
        <div className="tabs-bar" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === "organization" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("organization");
              setPage(1);
            }}
          >
            Organization Attendance
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "my" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("my");
              setPage(1);
            }}
          >
            My History
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "corrections" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("corrections");
              setPage(1);
            }}
          >
            Corrections
          </button>
        </div>

        {activeTab === "my" && myError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorMessage message={myError} />
          </div>
        )}

        <div className="toolbar" style={{ marginBottom: 16 }}>
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search by employee, event, or session..."
          />

          <div className="toolbar-filters">
            {activeTab !== "corrections" ? (
              <>
                <input
                  type="date"
                  className="filter-input"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by date"
                />
                {activeTab === "organization" && (
                  <select
                    className="filter-select"
                    value={employeeFilter}
                    onChange={(e) => {
                      setEmployeeFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter by employee"
                  >
                    <option value="all">All employees</option>
                    {employees.map((emp) => {
                      const id = getRecordId(emp);
                      return (
                        <option key={id} value={id}>
                          {emp.employee_code}
                        </option>
                      );
                    })}
                  </select>
                )}
                <select
                  className="filter-select"
                  value={eventFilter}
                  onChange={(e) => {
                    setEventFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by event type"
                >
                  <option value="all">All events</option>
                  <option value="check_in">Check in</option>
                  <option value="check_out">Check out</option>
                </select>
              </>
            ) : (
              <>
                <select
                  className="filter-select"
                  value={correctionStatusFilter}
                  onChange={(e) => {
                    setCorrectionStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter corrections by status"
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="applied">Applied</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setCorrectionFormError("");
                    setCorrectionModalOpen(true);
                  }}
                >
                  + Request Correction
                </button>
              </>
            )}
          </div>
        </div>

        <DataTable
          columns={
            activeTab === "corrections" ? correctionColumns : attendanceColumns
          }
          rows={paginatedRows}
          loading={loading}
          emptyTitle={
            activeTab === "corrections"
              ? "No correction requests found"
              : "No attendance records found"
          }
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={activeRows.length}
          onPageChange={setPage}
        />
      </div>

      <Modal
        isOpen={Boolean(viewingRecord)}
        title="Attendance Event Details"
        onClose={() => setViewingRecord(null)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewingRecord(null)}
          >
            Close
          </button>
        }
      >
        {viewingRecord && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-label">Event ID</span>
              <span className="detail-value">{viewingRecord.id}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Employee</span>
              <span className="detail-value">
                {employeeMap.get(viewingRecord.employee_id) ||
                  viewingRecord.employee_id}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Event Type</span>
              <span className="detail-value">
                <StatusBadge status={viewingRecord.event_type} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Event Time</span>
              <span className="detail-value">
                {formatDateTime(viewingRecord.event_time)}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Source</span>
              <span className="detail-value">{viewingRecord.source}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Session ID</span>
              <span className="detail-value">{viewingRecord.session_id}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={correctionModalOpen}
        title="Request Attendance Correction"
        onClose={() => !submittingCorrection && setCorrectionModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingCorrection}
              onClick={() => setCorrectionModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="correction-form"
              className="btn btn-primary"
              disabled={submittingCorrection}
            >
              {submittingCorrection ? "Submitting..." : "Submit Request"}
            </button>
          </>
        }
      >
        <form
          id="correction-form"
          className="form-grid"
          onSubmit={handleCreateCorrection}
        >
          {correctionFormError && (
            <div className="form-field full-width">
              <ErrorMessage message={correctionFormError} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="corr-type">Correction Type *</label>
            <select
              id="corr-type"
              value={correctionForm.correction_type}
              onChange={(e) =>
                setCorrectionForm((prev) => ({
                  ...prev,
                  correction_type: e.target.value,
                }))
              }
            >
              <option value="missing_check_in">Missing Check In</option>
              <option value="missing_check_out">Missing Check Out</option>
              <option value="adjust_check_in">Adjust Check In</option>
              <option value="adjust_check_out">Adjust Check Out</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="corr-date">Attendance Date *</label>
            <input
              id="corr-date"
              type="date"
              required
              value={correctionForm.attendance_date}
              onChange={(e) =>
                setCorrectionForm((prev) => ({
                  ...prev,
                  attendance_date: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="corr-time">Proposed Event Time *</label>
            <input
              id="corr-time"
              type="datetime-local"
              required
              value={correctionForm.proposed_event_time}
              onChange={(e) =>
                setCorrectionForm((prev) => ({
                  ...prev,
                  proposed_event_time: e.target.value,
                }))
              }
            />
          </div>
          {(correctionForm.correction_type === "adjust_check_in" ||
            correctionForm.correction_type === "adjust_check_out") && (
            <div className="form-field">
              <label htmlFor="corr-orig">Original Event ID *</label>
              <input
                id="corr-orig"
                type="text"
                required
                value={correctionForm.original_event_id}
                onChange={(e) =>
                  setCorrectionForm((prev) => ({
                    ...prev,
                    original_event_id: e.target.value,
                  }))
                }
                placeholder="24-char Attendance Event ID"
              />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="corr-reason">Reason * (min 10 characters)</label>
            <textarea
              id="corr-reason"
              rows={3}
              required
              minLength={10}
              maxLength={500}
              value={correctionForm.reason}
              onChange={(e) =>
                setCorrectionForm((prev) => ({
                  ...prev,
                  reason: e.target.value,
                }))
              }
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(reviewTarget)}
        title={
          reviewTarget?.action === "approve"
            ? "Approve Correction Request"
            : "Reject Correction Request"
        }
        size="sm"
        onClose={() => !submittingReview && setReviewTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingReview}
              onClick={() => setReviewTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="corr-review-form"
              className={`btn btn-${reviewTarget?.action === "approve" ? "success" : "danger"}`}
              disabled={submittingReview}
            >
              {submittingReview
                ? "Submitting..."
                : reviewTarget?.action === "approve"
                  ? "Approve"
                  : "Reject"}
            </button>
          </>
        }
      >
        <form id="corr-review-form" onSubmit={handleReviewSubmit}>
          {reviewError && (
            <div style={{ marginBottom: 12 }}>
              <ErrorMessage message={reviewError} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="corr-rev-reason">
              Review Reason * (min 5 characters)
            </label>
            <textarea
              id="corr-rev-reason"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default Attendance;

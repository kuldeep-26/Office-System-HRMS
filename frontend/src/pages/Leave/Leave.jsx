import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import LeaveDetails from "./LeaveDetails";
import {
  cancelLeaveRequest,
  createLeaveRequest,
  createLeaveType,
  getLeaveTypes,
  getMyLeaveBalances,
  getMyLeaveRequests,
  getOrganizationLeaveRequests,
  reviewLeaveRequest,
  updateLeaveRequest,
  updateLeaveType,
  updateLeaveTypeStatus,
} from "../../services/leaveService";
import { getEmployees } from "../../services/employeeService";
import {
  formatDate,
  getRecordId,
  isValidObjectId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Leave({ onNotify, onLeaveChanged }) {
  const [activeTab, setActiveTab] = useState("organization");
  const [orgRequests, setOrgRequests] = useState([]);
  const [requests, setRequests] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balances, setBalances] = useState([]);

  const [loading, setLoading] = useState(true);
  const [orgError, setOrgError] = useState("");
  const [requestsError, setRequestsError] = useState("");
  const [typesError, setTypesError] = useState("");
  const [balancesError, setBalancesError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewingRequest, setViewingRequest] = useState(null);
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [requestForm, setRequestForm] = useState({
    leave_type_id: "",
    start_date: "",
    end_date: "",
    reason: "",
  });
  const [requestFormError, setRequestFormError] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const [reviewModal, setReviewModal] = useState({
    open: false,
    requestId: "",
    status: "approved",
    comment: "",
    error: "",
    submitting: false,
  });

  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState(null);
  const [typeForm, setTypeForm] = useState({
    leave_code: "",
    leave_name: "",
    description: "",
    is_paid: true,
    requires_document: false,
  });
  const [typeFormError, setTypeFormError] = useState("");
  const [submittingType, setSubmittingType] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setOrgError("");
    setRequestsError("");
    setTypesError("");
    setBalancesError("");

    const [orgRes, reqRes, typeRes, balRes, empRes] = await Promise.allSettled([
      getOrganizationLeaveRequests({ skip: 0, limit: 100 }),
      getMyLeaveRequests({ skip: 0, limit: 100 }),
      getLeaveTypes({ skip: 0, limit: 100 }),
      getMyLeaveBalances(),
      getEmployees({ skip: 0, limit: 100 }),
    ]);

    if (orgRes.status === "fulfilled") {
      setOrgRequests(normalizeList(orgRes.value));
    } else {
      setOrgRequests([]);
      setOrgError(
        orgRes.reason?.message || "Unable to load organization leave requests.",
      );
    }

    if (reqRes.status === "fulfilled") {
      setRequests(normalizeList(reqRes.value));
    } else {
      setRequests([]);
      setRequestsError(
        reqRes.reason?.message || "Unable to load leave requests.",
      );
    }

    if (typeRes.status === "fulfilled") {
      setLeaveTypes(normalizeList(typeRes.value));
    } else {
      setTypesError(typeRes.reason?.message || "Unable to load leave types.");
    }

    if (balRes.status === "fulfilled") {
      setBalances(normalizeList(balRes.value));
    } else {
      setBalancesError(
        balRes.reason?.message || "Unable to load leave balances.",
      );
    }

    if (empRes.status === "fulfilled") {
      setEmployees(normalizeList(empRes.value));
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const leaveTypeMap = useMemo(
    () => toLookupMap(leaveTypes, "leave_name"),
    [leaveTypes],
  );
  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const filteredRequests = useMemo(() => {
    const source = activeTab === "organization" ? orgRequests : requests;
    const q = search.trim().toLowerCase();
    return source.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) return false;
      if (!q) return true;
      const typeName = leaveTypeMap.get(req.leave_type_id) || "";
      const empCode = employeeMap.get(req.employee_id) || "";
      return [
        empCode,
        typeName,
        req.reason,
        req.status,
        req.start_date,
        req.end_date,
        req.id,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [
    activeTab,
    orgRequests,
    requests,
    statusFilter,
    search,
    leaveTypeMap,
    employeeMap,
  ]);

  const filteredTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaveTypes.filter((item) => {
      if (!q) return true;
      return [item.leave_code, item.leave_name, item.description]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [leaveTypes, search]);

  const activeRows =
    activeTab === "organization" || activeTab === "requests"
      ? filteredRequests
      : activeTab === "types"
        ? filteredTypes
        : balances;

  const paginatedRows = useMemo(
    () => paginateItems(activeRows, page, PAGE_SIZE),
    [activeRows, page],
  );

  function openNewRequestModal() {
    setEditingRequest(null);
    setRequestForm({
      leave_type_id: leaveTypes[0] ? getRecordId(leaveTypes[0]) : "",
      start_date: "",
      end_date: "",
      reason: "",
    });
    setRequestFormError("");
    setRequestModalOpen(true);
  }

  function openEditRequestModal(req) {
    setEditingRequest(req);
    setRequestForm({
      leave_type_id: req.leave_type_id || "",
      start_date: String(req.start_date || "").slice(0, 10),
      end_date: String(req.end_date || "").slice(0, 10),
      reason: req.reason || "",
    });
    setRequestFormError("");
    setRequestModalOpen(true);
  }

  async function handleSaveRequest(event) {
    event.preventDefault();
    setRequestFormError("");

    if (requestForm.end_date < requestForm.start_date) {
      setRequestFormError("End date cannot be before start date.");
      return;
    }
    if (requestForm.reason.trim().length < 3) {
      setRequestFormError("Reason must be at least 3 characters.");
      return;
    }

    setSubmittingRequest(true);
    try {
      if (editingRequest) {
        await updateLeaveRequest(getRecordId(editingRequest), {
          start_date: requestForm.start_date,
          end_date: requestForm.end_date,
          reason: requestForm.reason.trim(),
        });
        onNotify?.("Leave request updated.", "success");
      } else {
        await createLeaveRequest({
          leave_type_id: requestForm.leave_type_id,
          start_date: requestForm.start_date,
          end_date: requestForm.end_date,
          reason: requestForm.reason.trim(),
        });
        onNotify?.("Leave request submitted.", "success");
      }
      setRequestModalOpen(false);
      await loadData();
      onLeaveChanged?.();
    } catch (err) {
      setRequestFormError(err.message || "Unable to save leave request.");
    } finally {
      setSubmittingRequest(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelLeaveRequest(getRecordId(cancelTarget));
      onNotify?.("Leave request cancelled.", "success");
      setCancelTarget(null);
      await loadData();
      onLeaveChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Unable to cancel leave request.", "error");
    } finally {
      setCancelling(false);
    }
  }

  function openReviewModal(request = null, status = "approved") {
    setReviewModal({
      open: true,
      requestId: request ? getRecordId(request) : "",
      status,
      comment: "",
      error: "",
      submitting: false,
    });
  }

  async function handleReviewSubmit(event) {
    event.preventDefault();
    const trimmedId = reviewModal.requestId.trim();
    if (!isValidObjectId(trimmedId)) {
      setReviewModal((prev) => ({
        ...prev,
        error: "Please enter a valid 24-character Leave Request ID.",
      }));
      return;
    }

    setReviewModal((prev) => ({ ...prev, error: "", submitting: true }));
    try {
      await reviewLeaveRequest(trimmedId, {
        status: reviewModal.status,
        review_comment: reviewModal.comment.trim() || null,
      });
      onNotify?.(`Leave request ${reviewModal.status}.`, "success");
      setReviewModal((prev) => ({ ...prev, open: false, submitting: false }));
      await loadData();
      onLeaveChanged?.();
    } catch (err) {
      setReviewModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || "Unable to review leave request.",
      }));
    }
  }

  async function handleSaveLeaveType(event) {
    event.preventDefault();
    setTypeFormError("");
    if (
      typeForm.leave_code.trim().length < 2 ||
      typeForm.leave_name.trim().length < 2
    ) {
      setTypeFormError("Leave code and name must each be at least 2 characters.");
      return;
    }

    setSubmittingType(true);
    try {
      const payload = {
        leave_code: typeForm.leave_code.trim().toUpperCase(),
        leave_name: typeForm.leave_name.trim(),
        description: typeForm.description.trim() || null,
        is_paid: Boolean(typeForm.is_paid),
        requires_document: Boolean(typeForm.requires_document),
      };
      if (editingType) {
        await updateLeaveType(getRecordId(editingType), payload);
        onNotify?.("Leave type updated.", "success");
      } else {
        await createLeaveType(payload);
        onNotify?.("Leave type created.", "success");
      }
      setTypeModalOpen(false);
      await loadData();
    } catch (err) {
      setTypeFormError(err.message || "Unable to save leave type.");
    } finally {
      setSubmittingType(false);
    }
  }

  async function handleToggleTypeStatus(item) {
    const nextStatus = item.status === "active" ? "inactive" : "active";
    try {
      await updateLeaveTypeStatus(getRecordId(item), nextStatus);
      onNotify?.(`Leave type marked ${nextStatus}.`, "success");
      await loadData();
    } catch (err) {
      onNotify?.(err.message || "Unable to update leave type status.", "error");
    }
  }

  const requestColumns = [
    ...(activeTab === "organization"
      ? [
          {
            key: "employee_id",
            label: "Employee",
            render: (row) => employeeMap.get(row.employee_id) || row.employee_id,
          },
        ]
      : []),
    {
      key: "leave_type_id",
      label: "Leave Type",
      render: (row) => leaveTypeMap.get(row.leave_type_id) || row.leave_type_id,
    },
    {
      key: "start_date",
      label: "Start Date",
      render: (row) => formatDate(row.start_date),
    },
    {
      key: "end_date",
      label: "End Date",
      render: (row) => formatDate(row.end_date),
    },
    { key: "total_days", label: "Days" },
    { key: "reason", label: "Reason" },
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
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setViewingRequest(row)}
          >
            View
          </button>
          {row.status === "pending" && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openEditRequestModal(row)}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => openReviewModal(row, "approved")}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => openReviewModal(row, "rejected")}
              >
                Reject
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCancelTarget(row)}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const typeColumns = [
    { key: "leave_code", label: "Code" },
    { key: "leave_name", label: "Name" },
    {
      key: "is_paid",
      label: "Paid",
      render: (row) => (row.is_paid ? "Yes" : "No"),
    },
    {
      key: "requires_document",
      label: "Document Required",
      render: (row) => (row.requires_document ? "Yes" : "No"),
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
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setEditingType(row);
              setTypeForm({
                leave_code: row.leave_code || "",
                leave_name: row.leave_name || "",
                description: row.description || "",
                is_paid: Boolean(row.is_paid),
                requires_document: Boolean(row.requires_document),
              });
              setTypeFormError("");
              setTypeModalOpen(true);
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleToggleTypeStatus(row)}
          >
            {row.status === "active" ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  const balanceColumns = [
    {
      key: "leave_type_id",
      label: "Leave Type",
      render: (row) => leaveTypeMap.get(row.leave_type_id) || row.leave_type_id,
    },
    { key: "year", label: "Year" },
    { key: "allocated_days", label: "Allocated" },
    { key: "used_days", label: "Used" },
    { key: "pending_days", label: "Pending" },
    { key: "available_days", label: "Available" },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Leave Management</h1>
          <p className="page-subtitle">
            Manage leave requests, leave types, and leave balances.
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
            className="btn btn-secondary"
            onClick={() => openReviewModal(null, "approved")}
          >
            Review by Request ID
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openNewRequestModal}
          >
            + Apply Leave
          </button>
        </div>
      </div>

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
            Organization Requests
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "requests" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("requests");
              setPage(1);
            }}
          >
            My Leave Requests
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "types" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("types");
              setPage(1);
            }}
          >
            Leave Types
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "balances" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("balances");
              setPage(1);
            }}
          >
            My Balances
          </button>
        </div>

        {activeTab === "organization" && orgError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorMessage message={orgError} />
          </div>
        )}
        {activeTab === "requests" && requestsError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorMessage message={requestsError} />
          </div>
        )}
        {activeTab === "types" && typesError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorMessage message={typesError} />
          </div>
        )}
        {activeTab === "balances" && balancesError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorMessage message={balancesError} />
          </div>
        )}

        <div className="toolbar" style={{ marginBottom: 16 }}>
          {activeTab !== "balances" ? (
            <SearchBar
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder={
                activeTab === "requests"
                  ? "Search by leave type, reason, date..."
                  : "Search leave types..."
              }
            />
          ) : (
            <div />
          )}

          <div className="toolbar-filters">
            {activeTab === "organization" || activeTab === "requests" ? (
              <select
                className="filter-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter leave requests by status"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
            ) : null}
            {activeTab === "types" && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setEditingType(null);
                  setTypeForm({
                    leave_code: "",
                    leave_name: "",
                    description: "",
                    is_paid: true,
                    requires_document: false,
                  });
                  setTypeFormError("");
                  setTypeModalOpen(true);
                }}
              >
                + Add Leave Type
              </button>
            )}
          </div>
        </div>

        <DataTable
          columns={
            activeTab === "organization" || activeTab === "requests"
              ? requestColumns
              : activeTab === "types"
                ? typeColumns
                : balanceColumns
          }
          rows={paginatedRows}
          loading={loading}
          emptyTitle="No leave records found"
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={activeRows.length}
          onPageChange={setPage}
        />
      </div>

      <LeaveDetails
        isOpen={Boolean(viewingRequest)}
        request={viewingRequest}
        leaveTypeMap={leaveTypeMap}
        onClose={() => setViewingRequest(null)}
        onReview={(req, status) => openReviewModal(req, status)}
      />

      <Modal
        isOpen={requestModalOpen}
        title={editingRequest ? "Edit Leave Request" : "Apply for Leave"}
        onClose={() => !submittingRequest && setRequestModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingRequest}
              onClick={() => setRequestModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="leave-request-form"
              className="btn btn-primary"
              disabled={submittingRequest}
            >
              {submittingRequest ? "Saving..." : "Submit"}
            </button>
          </>
        }
      >
        <form
          id="leave-request-form"
          className="form-grid"
          onSubmit={handleSaveRequest}
        >
          {requestFormError && (
            <div className="form-field full-width">
              <ErrorMessage message={requestFormError} />
            </div>
          )}
          {!editingRequest && (
            <div className="form-field full-width">
              <label htmlFor="lr-type">Leave Type *</label>
              <select
                id="lr-type"
                required
                value={requestForm.leave_type_id}
                onChange={(e) =>
                  setRequestForm((prev) => ({
                    ...prev,
                    leave_type_id: e.target.value,
                  }))
                }
              >
                <option value="">Select leave type</option>
                {leaveTypes.map((lt) => {
                  const id = getRecordId(lt);
                  return (
                    <option key={id} value={id}>
                      {lt.leave_name} ({lt.leave_code})
                    </option>
                  );
                })}
              </select>
            </div>
          )}
          <div className="form-field">
            <label htmlFor="lr-start">Start Date *</label>
            <input
              id="lr-start"
              type="date"
              required
              value={requestForm.start_date}
              onChange={(e) =>
                setRequestForm((prev) => ({
                  ...prev,
                  start_date: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="lr-end">End Date *</label>
            <input
              id="lr-end"
              type="date"
              required
              value={requestForm.end_date}
              onChange={(e) =>
                setRequestForm((prev) => ({
                  ...prev,
                  end_date: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="lr-reason">Reason *</label>
            <textarea
              id="lr-reason"
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={requestForm.reason}
              onChange={(e) =>
                setRequestForm((prev) => ({ ...prev, reason: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={reviewModal.open}
        title="Review Leave Request"
        size="sm"
        onClose={() =>
          !reviewModal.submitting &&
          setReviewModal((prev) => ({ ...prev, open: false }))
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={reviewModal.submitting}
              onClick={() =>
                setReviewModal((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </button>
            <button
              type="submit"
              form="leave-review-form"
              className={`btn btn-${reviewModal.status === "approved" ? "success" : "danger"}`}
              disabled={reviewModal.submitting}
            >
              {reviewModal.submitting
                ? "Submitting..."
                : reviewModal.status === "approved"
                  ? "Approve"
                  : "Reject"}
            </button>
          </>
        }
      >
        <form
          id="leave-review-form"
          className="form-grid"
          onSubmit={handleReviewSubmit}
        >
          {reviewModal.error && (
            <div className="form-field full-width">
              <ErrorMessage message={reviewModal.error} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="rev-req-id">Leave Request ID *</label>
            <input
              id="rev-req-id"
              type="text"
              required
              value={reviewModal.requestId}
              onChange={(e) =>
                setReviewModal((prev) => ({
                  ...prev,
                  requestId: e.target.value,
                }))
              }
              placeholder="24-char Leave Request ID"
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="rev-decision">Decision *</label>
            <select
              id="rev-decision"
              value={reviewModal.status}
              onChange={(e) =>
                setReviewModal((prev) => ({ ...prev, status: e.target.value }))
              }
            >
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
            </select>
          </div>
          <div className="form-field full-width">
            <label htmlFor="rev-comment">Review Comment (optional)</label>
            <textarea
              id="rev-comment"
              rows={2}
              maxLength={500}
              value={reviewModal.comment}
              onChange={(e) =>
                setReviewModal((prev) => ({ ...prev, comment: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={typeModalOpen}
        title={editingType ? "Edit Leave Type" : "Add Leave Type"}
        size="sm"
        onClose={() => !submittingType && setTypeModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingType}
              onClick={() => setTypeModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="leave-type-form"
              className="btn btn-primary"
              disabled={submittingType}
            >
              {submittingType ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form
          id="leave-type-form"
          className="form-grid"
          onSubmit={handleSaveLeaveType}
        >
          {typeFormError && (
            <div className="form-field full-width">
              <ErrorMessage message={typeFormError} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="lt-code">Leave Code *</label>
            <input
              id="lt-code"
              type="text"
              required
              minLength={2}
              maxLength={30}
              value={typeForm.leave_code}
              onChange={(e) =>
                setTypeForm((prev) => ({ ...prev, leave_code: e.target.value }))
              }
              placeholder="e.g. CL"
            />
          </div>
          <div className="form-field">
            <label htmlFor="lt-name">Leave Name *</label>
            <input
              id="lt-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={typeForm.leave_name}
              onChange={(e) =>
                setTypeForm((prev) => ({ ...prev, leave_name: e.target.value }))
              }
              placeholder="e.g. Casual Leave"
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="lt-desc">Description</label>
            <textarea
              id="lt-desc"
              rows={2}
              maxLength={500}
              value={typeForm.description}
              onChange={(e) =>
                setTypeForm((prev) => ({
                  ...prev,
                  description: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field">
            <label>
              <input
                type="checkbox"
                checked={typeForm.is_paid}
                onChange={(e) =>
                  setTypeForm((prev) => ({
                    ...prev,
                    is_paid: e.target.checked,
                  }))
                }
                style={{ width: "auto", marginRight: 8 }}
              />
              Paid Leave
            </label>
          </div>
          <div className="form-field">
            <label>
              <input
                type="checkbox"
                checked={typeForm.requires_document}
                onChange={(e) =>
                  setTypeForm((prev) => ({
                    ...prev,
                    requires_document: e.target.checked,
                  }))
                }
                style={{ width: "auto", marginRight: 8 }}
              />
              Requires Document
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel Leave Request"
        message="Are you sure you want to cancel this pending leave request?"
        confirmLabel="Cancel Request"
        confirmVariant="danger"
        isLoading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}

export default Leave;

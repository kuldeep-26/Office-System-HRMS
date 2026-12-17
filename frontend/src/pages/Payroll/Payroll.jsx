import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { getEmployees } from "../../services/employeeService";
import {
  calculatePayrollRun,
  createPayrollRun,
  createSalaryStructure,
  getMyPayslip,
  getPayrollRun,
  getPayrollRuns,
  getSalaryStructures,
  updatePayrollRunStatus,
} from "../../services/payrollService";
import {
  formatDate,
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Payroll({ onNotify }) {
  const [activeTab, setActiveTab] = useState("runs");
  const [runs, setRuns] = useState([]);
  const [structures, setStructures] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);

  const [createRunOpen, setCreateRunOpen] = useState(false);
  const [runForm, setRunForm] = useState({ period_start: "", period_end: "" });
  const [runError, setRunError] = useState("");
  const [submittingRun, setSubmittingRun] = useState(false);

  const [viewingRun, setViewingRun] = useState(null);
  const [myPayslip, setMyPayslip] = useState(null);
  const [statusModal, setStatusModal] = useState({
    open: false,
    run: null,
    status: "approved",
    remarks: "",
    error: "",
    submitting: false,
  });

  const [structureOpen, setStructureOpen] = useState(false);
  const [structureForm, setStructureForm] = useState({
    name: "",
    description: "",
    employee_id: "",
    currency: "INR",
    effective_from: "",
    effective_to: "",
    components: [
      {
        name: "Basic Salary",
        component_type: "earning",
        calculation_type: "fixed",
        amount: "",
        percentage: "",
        percentage_of: "",
        is_taxable: true,
      },
    ],
  });
  const [structureError, setStructureError] = useState("");
  const [submittingStructure, setSubmittingStructure] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const [runsRes, structRes, empRes] = await Promise.allSettled([
      getPayrollRuns({ skip: 0, limit: 100 }),
      getSalaryStructures({ skip: 0, limit: 100 }),
      getEmployees({ skip: 0, limit: 100 }),
    ]);

    if (runsRes.status === "fulfilled") {
      setRuns(normalizeList(runsRes.value));
    } else if (activeTab === "runs") {
      setError(runsRes.reason?.message || "Unable to load payroll runs.");
    }

    if (structRes.status === "fulfilled") {
      setStructures(normalizeList(structRes.value));
    } else if (activeTab === "structures") {
      setError(
        structRes.reason?.message || "Unable to load salary structures.",
      );
    }

    if (empRes.status === "fulfilled") {
      setEmployees(normalizeList(empRes.value));
    }

    setLoading(false);
  }, [activeTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const activeRows = activeTab === "runs" ? runs : structures;
  const paginatedRows = useMemo(
    () => paginateItems(activeRows, page, PAGE_SIZE),
    [activeRows, page],
  );

  async function handleCreateRun(event) {
    event.preventDefault();
    setRunError("");
    if (runForm.period_end < runForm.period_start) {
      setRunError("Period end cannot be earlier than period start.");
      return;
    }
    setSubmittingRun(true);
    try {
      await createPayrollRun(runForm);
      onNotify?.("Payroll run created.", "success");
      setCreateRunOpen(false);
      setRunForm({ period_start: "", period_end: "" });
      await loadData();
    } catch (err) {
      setRunError(err.message || "Unable to create payroll run.");
    } finally {
      setSubmittingRun(false);
    }
  }

  async function handleCalculateRun(run) {
    try {
      await calculatePayrollRun(getRecordId(run));
      onNotify?.("Payroll run calculated.", "success");
      await loadData();
    } catch (err) {
      onNotify?.(err.message || "Unable to calculate payroll run.", "error");
    }
  }

  async function handleViewRun(run) {
    try {
      const details = await getPayrollRun(getRecordId(run));
      setViewingRun(details);
    } catch (err) {
      onNotify?.(err.message || "Unable to load payroll details.", "error");
    }
  }

  async function handleViewMyPayslip(run) {
    try {
      const payslip = await getMyPayslip(getRecordId(run));
      setMyPayslip(payslip);
    } catch (err) {
      onNotify?.(err.message || "Unable to load your payslip.", "error");
    }
  }

  async function handleStatusSubmit(event) {
    event.preventDefault();
    setStatusModal((prev) => ({ ...prev, error: "", submitting: true }));
    try {
      await updatePayrollRunStatus(getRecordId(statusModal.run), {
        status: statusModal.status,
        remarks: statusModal.remarks.trim() || null,
      });
      onNotify?.(`Payroll run marked ${statusModal.status}.`, "success");
      setStatusModal((prev) => ({ ...prev, open: false, submitting: false }));
      await loadData();
    } catch (err) {
      setStatusModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || "Unable to update payroll status.",
      }));
    }
  }

  function addComponentRow() {
    setStructureForm((prev) => ({
      ...prev,
      components: [
        ...prev.components,
        {
          name: "",
          component_type: "earning",
          calculation_type: "fixed",
          amount: "",
          percentage: "",
          percentage_of: "",
          is_taxable: true,
        },
      ],
    }));
  }

  function updateComponentRow(index, field, value) {
    setStructureForm((prev) => ({
      ...prev,
      components: prev.components.map((comp, idx) =>
        idx === index ? { ...comp, [field]: value } : comp,
      ),
    }));
  }

  async function handleCreateStructure(event) {
    event.preventDefault();
    setStructureError("");
    if (!structureForm.employee_id) {
      setStructureError("Please select an employee.");
      return;
    }

    const components = structureForm.components.map((comp) => {
      if (comp.calculation_type === "fixed") {
        return {
          name: comp.name.trim(),
          component_type: comp.component_type,
          calculation_type: "fixed",
          amount: Number(comp.amount || 0),
          is_taxable: Boolean(comp.is_taxable),
          is_active: true,
        };
      }
      return {
        name: comp.name.trim(),
        component_type: comp.component_type,
        calculation_type: "percentage",
        percentage: Number(comp.percentage || 0),
        percentage_of: comp.percentage_of.trim(),
        is_taxable: Boolean(comp.is_taxable),
        is_active: true,
      };
    });

    setSubmittingStructure(true);
    try {
      await createSalaryStructure({
        name: structureForm.name.trim(),
        description: structureForm.description.trim() || null,
        employee_id: structureForm.employee_id,
        currency: structureForm.currency.trim().toUpperCase(),
        effective_from: structureForm.effective_from,
        effective_to: structureForm.effective_to || null,
        components,
      });
      onNotify?.("Salary structure created.", "success");
      setStructureOpen(false);
      await loadData();
    } catch (err) {
      setStructureError(err.message || "Unable to create salary structure.");
    } finally {
      setSubmittingStructure(false);
    }
  }

  const runColumns = [
    {
      key: "period_start",
      label: "Period Start",
      render: (row) => formatDate(row.period_start),
    },
    {
      key: "period_end",
      label: "Period End",
      render: (row) => formatDate(row.period_end),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "employees",
      label: "Employees Processed",
      render: (row) =>
        Array.isArray(row.employee_results)
          ? row.employee_results.length
          : (row.total_employees ?? "—"),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="table-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleViewRun(row)}
          >
            Details
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleViewMyPayslip(row)}
          >
            My Payslip
          </button>
          {row.status === "draft" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleCalculateRun(row)}
            >
              Calculate
            </button>
          )}
          {row.status !== "approved" && row.status !== "rejected" && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setStatusModal({
                  open: true,
                  run: row,
                  status:
                    row.status === "draft" ? "pending_approval" : "approved",
                  remarks: "",
                  error: "",
                  submitting: false,
                })
              }
            >
              Status
            </button>
          )}
        </div>
      ),
    },
  ];

  const structureColumns = [
    { key: "name", label: "Structure Name" },
    {
      key: "employee_id",
      label: "Employee",
      render: (row) =>
        employeeMap.get(row.employee_id) ||
        row.employee_id ||
        row.grade_id ||
        "—",
    },
    { key: "currency", label: "Currency" },
    {
      key: "effective_from",
      label: "Effective From",
      render: (row) => formatDate(row.effective_from),
    },
    {
      key: "components",
      label: "Components",
      render: (row) =>
        Array.isArray(row.components) ? row.components.length : 0,
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Payroll</h1>
          <p className="page-subtitle">
            Manage payroll runs, calculations, payslips, and salary structures.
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
          {activeTab === "runs" ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setRunError("");
                setCreateRunOpen(true);
              }}
            >
              + New Payroll Run
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStructureError("");
                setStructureOpen(true);
              }}
            >
              + New Salary Structure
            </button>
          )}
        </div>
      </div>

      <ErrorMessage message={error} onRetry={loadData} />

      <div className="panel-card">
        <div className="tabs-bar" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === "runs" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("runs");
              setPage(1);
            }}
          >
            Payroll Runs
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "structures" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("structures");
              setPage(1);
            }}
          >
            Salary Structures
          </button>
        </div>

        <DataTable
          columns={activeTab === "runs" ? runColumns : structureColumns}
          rows={paginatedRows}
          loading={loading}
          emptyTitle={
            activeTab === "runs"
              ? "No payroll runs found"
              : "No salary structures found"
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
        isOpen={createRunOpen}
        title="Create Payroll Run"
        size="sm"
        onClose={() => !submittingRun && setCreateRunOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingRun}
              onClick={() => setCreateRunOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-run-form"
              className="btn btn-primary"
              disabled={submittingRun}
            >
              {submittingRun ? "Creating..." : "Create"}
            </button>
          </>
        }
      >
        <form
          id="payroll-run-form"
          className="form-grid"
          onSubmit={handleCreateRun}
        >
          {runError && (
            <div className="form-field full-width">
              <ErrorMessage message={runError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="pr-start">Period Start *</label>
            <input
              id="pr-start"
              type="date"
              required
              value={runForm.period_start}
              onChange={(e) =>
                setRunForm((prev) => ({
                  ...prev,
                  period_start: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="pr-end">Period End *</label>
            <input
              id="pr-end"
              type="date"
              required
              value={runForm.period_end}
              onChange={(e) =>
                setRunForm((prev) => ({ ...prev, period_end: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewingRun)}
        title="Payroll Run Details"
        size="lg"
        onClose={() => setViewingRun(null)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewingRun(null)}
          >
            Close
          </button>
        }
      >
        {viewingRun && (
          <div className="page-section">
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Period</span>
                <span className="detail-value">
                  {formatDate(viewingRun.period_start)} to{" "}
                  {formatDate(viewingRun.period_end)}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Status</span>
                <span className="detail-value">
                  <StatusBadge status={viewingRun.status} />
                </span>
              </div>
            </div>
            {Array.isArray(viewingRun.employee_results) &&
              viewingRun.employee_results.length > 0 && (
                <DataTable
                  columns={[
                    {
                      key: "employee_id",
                      label: "Employee",
                      render: (r) =>
                        employeeMap.get(r.employee_id) || r.employee_id,
                    },
                    { key: "currency", label: "Currency" },
                    { key: "gross_pay", label: "Gross Pay" },
                    { key: "unpaid_leave_days", label: "Unpaid Days" },
                    { key: "net_pay", label: "Net Pay" },
                  ]}
                  rows={viewingRun.employee_results}
                  rowKey={(r, i) => r.employee_id || i}
                />
              )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(myPayslip)}
        title="My Payslip"
        onClose={() => setMyPayslip(null)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setMyPayslip(null)}
          >
            Close
          </button>
        }
      >
        {myPayslip && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-label">Currency</span>
              <span className="detail-value">{myPayslip.currency}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Gross Pay</span>
              <span className="detail-value">{myPayslip.gross_pay}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Unpaid Leave Days</span>
              <span className="detail-value">
                {myPayslip.unpaid_leave_days}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Net Pay</span>
              <span className="detail-value">{myPayslip.net_pay}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={statusModal.open}
        title="Update Payroll Status"
        size="sm"
        onClose={() =>
          !statusModal.submitting &&
          setStatusModal((prev) => ({ ...prev, open: false }))
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={statusModal.submitting}
              onClick={() =>
                setStatusModal((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-status-form"
              className="btn btn-primary"
              disabled={statusModal.submitting}
            >
              {statusModal.submitting ? "Updating..." : "Update"}
            </button>
          </>
        }
      >
        <form
          id="payroll-status-form"
          className="form-grid"
          onSubmit={handleStatusSubmit}
        >
          {statusModal.error && (
            <div className="form-field full-width">
              <ErrorMessage message={statusModal.error} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="ps-status">Status *</label>
            <select
              id="ps-status"
              value={statusModal.status}
              onChange={(e) =>
                setStatusModal((prev) => ({ ...prev, status: e.target.value }))
              }
            >
              {statusModal.run?.status === "draft" ? (
                <option value="pending_approval">Pending Approval</option>
              ) : (
                <>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </>
              )}
            </select>
          </div>
          <div className="form-field full-width">
            <label htmlFor="ps-remarks">Remarks</label>
            <textarea
              id="ps-remarks"
              rows={2}
              maxLength={500}
              value={statusModal.remarks}
              onChange={(e) =>
                setStatusModal((prev) => ({
                  ...prev,
                  remarks: e.target.value,
                }))
              }
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={structureOpen}
        title="Create Salary Structure"
        size="lg"
        onClose={() => !submittingStructure && setStructureOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingStructure}
              onClick={() => setStructureOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="salary-structure-form"
              className="btn btn-primary"
              disabled={submittingStructure}
            >
              {submittingStructure ? "Saving..." : "Create Structure"}
            </button>
          </>
        }
      >
        <form
          id="salary-structure-form"
          className="form-grid"
          onSubmit={handleCreateStructure}
        >
          {structureError && (
            <div className="form-field full-width">
              <ErrorMessage message={structureError} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="ss-name">Structure Name *</label>
            <input
              id="ss-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={structureForm.name}
              onChange={(e) =>
                setStructureForm((prev) => ({ ...prev, name: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="ss-emp">Employee *</label>
            <select
              id="ss-emp"
              required
              value={structureForm.employee_id}
              onChange={(e) =>
                setStructureForm((prev) => ({
                  ...prev,
                  employee_id: e.target.value,
                }))
              }
            >
              <option value="">Select employee</option>
              {employees.map((emp) => {
                const id = getRecordId(emp);
                return (
                  <option key={id} value={id}>
                    {emp.employee_code}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="ss-curr">Currency (3-letter) *</label>
            <input
              id="ss-curr"
              type="text"
              required
              minLength={3}
              maxLength={3}
              value={structureForm.currency}
              onChange={(e) =>
                setStructureForm((prev) => ({
                  ...prev,
                  currency: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="ss-from">Effective From *</label>
            <input
              id="ss-from"
              type="date"
              required
              value={structureForm.effective_from}
              onChange={(e) =>
                setStructureForm((prev) => ({
                  ...prev,
                  effective_from: e.target.value,
                }))
              }
            />
          </div>

          <div className="form-field full-width">
            <div className="toolbar" style={{ marginBottom: 8 }}>
              <label>Components *</label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={addComponentRow}
              >
                + Add Component
              </button>
            </div>
            {structureForm.components.map((comp, idx) => (
              <div
                key={idx}
                className="form-grid"
                style={{
                  padding: 12,
                  border: "1px solid #e8ebf2",
                  borderRadius: 10,
                  marginBottom: 8,
                }}
              >
                <div className="form-field">
                  <label>Name *</label>
                  <input
                    type="text"
                    required
                    value={comp.name}
                    onChange={(e) =>
                      updateComponentRow(idx, "name", e.target.value)
                    }
                  />
                </div>
                <div className="form-field">
                  <label>Type *</label>
                  <select
                    value={comp.component_type}
                    onChange={(e) =>
                      updateComponentRow(idx, "component_type", e.target.value)
                    }
                  >
                    <option value="earning">Earning</option>
                    <option value="deduction">Deduction</option>
                  </select>
                </div>
                <div className="form-field">
                  <label>Calculation *</label>
                  <select
                    value={comp.calculation_type}
                    onChange={(e) =>
                      updateComponentRow(
                        idx,
                        "calculation_type",
                        e.target.value,
                      )
                    }
                  >
                    <option value="fixed">Fixed</option>
                    <option value="percentage">Percentage</option>
                  </select>
                </div>
                {comp.calculation_type === "fixed" ? (
                  <div className="form-field">
                    <label>Amount *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={comp.amount}
                      onChange={(e) =>
                        updateComponentRow(idx, "amount", e.target.value)
                      }
                    />
                  </div>
                ) : (
                  <>
                    <div className="form-field">
                      <label>Percentage *</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        required
                        value={comp.percentage}
                        onChange={(e) =>
                          updateComponentRow(idx, "percentage", e.target.value)
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label>Percentage Of *</label>
                      <input
                        type="text"
                        required
                        value={comp.percentage_of}
                        onChange={(e) =>
                          updateComponentRow(
                            idx,
                            "percentage_of",
                            e.target.value,
                          )
                        }
                        placeholder="e.g. Basic Salary"
                      />
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default Payroll;

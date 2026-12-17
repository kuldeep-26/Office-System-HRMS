import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import {
  createDepartment,
  getDepartments,
  updateDepartment,
  updateDepartmentStatus,
} from "../../services/departmentService";
import {
  getRecordId,
  normalizeList,
  paginateItems,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Departments({ onNotify }) {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewing, setViewing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ department_name: "", description: "" });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getDepartments({ skip: 0, limit: 100 });
      setDepartments(normalizeList(data));
    } catch (err) {
      setError(err.message || "Unable to load departments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return [item.department_name, item.description, getRecordId(item)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [departments, search, statusFilter]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  function openCreate() {
    setEditing(null);
    setForm({ department_name: "", description: "" });
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      department_name: item.department_name || "",
      description: item.description || "",
    });
    setFormError("");
    setFormOpen(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    const name = form.department_name.trim();
    if (name.length < 2 || name.length > 100) {
      setFormError("Department name must be between 2 and 100 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        department_name: name,
        description: form.description.trim() || null,
      };
      if (editing) {
        await updateDepartment(getRecordId(editing), payload);
        onNotify?.("Department updated.", "success");
      } else {
        await createDepartment(payload);
        onNotify?.("Department created.", "success");
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Unable to save department.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusConfirm() {
    if (!statusTarget) return;
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === "active" ? "inactive" : "active";
    try {
      await updateDepartmentStatus(getRecordId(statusTarget), nextStatus);
      onNotify?.(`Department marked ${nextStatus}.`, "success");
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      onNotify?.(err.message || "Unable to update department status.", "error");
    } finally {
      setStatusUpdating(false);
    }
  }

  const columns = [
    { key: "department_name", label: "Department Name" },
    {
      key: "description",
      label: "Description",
      render: (row) => row.description || "—",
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
            onClick={() => setViewing(row)}
          >
            View
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => openEdit(row)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setStatusTarget(row)}
          >
            {row.status === "active" ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Departments</h1>
          <p className="page-subtitle">
            Organize teams and business units across your organization.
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
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            + Add Department
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={loadData} />

      <div className="panel-card">
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search departments..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter departments by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle="No departments found"
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={setPage}
        />
      </div>

      <Modal
        isOpen={Boolean(viewing)}
        title="Department Details"
        size="sm"
        onClose={() => setViewing(null)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewing(null)}
          >
            Close
          </button>
        }
      >
        {viewing && (
          <div className="detail-grid">
            <div className="detail-item full-width">
              <span className="detail-label">Department Name</span>
              <span className="detail-value">{viewing.department_name}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Status</span>
              <span className="detail-value">
                <StatusBadge status={viewing.status} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">ID</span>
              <span className="detail-value">{getRecordId(viewing)}</span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Description</span>
              <span className="detail-value">
                {viewing.description || "—"}
              </span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={formOpen}
        title={editing ? "Edit Department" : "Add Department"}
        size="sm"
        onClose={() => !submitting && setFormOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="department-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="department-form" className="form-grid" onSubmit={handleSave}>
          {formError && (
            <div className="form-field full-width">
              <ErrorMessage message={formError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="dept-name">Department Name *</label>
            <input
              id="dept-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={form.department_name}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  department_name: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="dept-desc">Description</label>
            <textarea
              id="dept-desc"
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title="Update Department Status"
        message={`Mark "${statusTarget?.department_name || ""}" as ${statusTarget?.status === "active" ? "inactive" : "active"}?`}
        confirmLabel={
          statusTarget?.status === "active" ? "Deactivate" : "Activate"
        }
        confirmVariant={
          statusTarget?.status === "active" ? "danger" : "success"
        }
        isLoading={statusUpdating}
        onConfirm={handleStatusConfirm}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

export default Departments;

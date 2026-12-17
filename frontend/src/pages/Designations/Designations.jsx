import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import {
  createDesignation,
  getDesignations,
  updateDesignation,
  updateDesignationStatus,
} from "../../services/designationService";
import { getDepartments } from "../../services/departmentService";
import {
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Designations({ onNotify }) {
  const [designations, setDesignations] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    designation_name: "",
    department_id: "",
    description: "",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [desigRes, deptRes] = await Promise.allSettled([
        getDesignations({ skip: 0, limit: 100 }),
        getDepartments({ skip: 0, limit: 100 }),
      ]);
      if (desigRes.status === "rejected") throw desigRes.reason;
      setDesignations(normalizeList(desigRes.value));
      setDepartments(
        deptRes.status === "fulfilled" ? normalizeList(deptRes.value) : [],
      );
    } catch (err) {
      setError(err.message || "Unable to load designations.");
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

  const departmentMap = useMemo(
    () => toLookupMap(departments, "department_name"),
    [departments],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return designations.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const deptName = departmentMap.get(item.department_id) || "";
      return [item.designation_name, item.description, deptName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [designations, search, statusFilter, departmentMap]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  function openCreate() {
    setEditing(null);
    setForm({ designation_name: "", department_id: "", description: "" });
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      designation_name: item.designation_name || "",
      department_id: item.department_id || "",
      description: item.description || "",
    });
    setFormError("");
    setFormOpen(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    const name = form.designation_name.trim();
    if (name.length < 2 || name.length > 100) {
      setFormError("Designation name must be between 2 and 100 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        designation_name: name,
        department_id: form.department_id || null,
        description: form.description.trim() || null,
      };
      if (editing) {
        await updateDesignation(getRecordId(editing), payload);
        onNotify?.("Designation updated.", "success");
      } else {
        await createDesignation(payload);
        onNotify?.("Designation created.", "success");
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Unable to save designation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusConfirm() {
    if (!statusTarget) return;
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === "active" ? "inactive" : "active";
    try {
      await updateDesignationStatus(getRecordId(statusTarget), nextStatus);
      onNotify?.(`Designation marked ${nextStatus}.`, "success");
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      onNotify?.(
        err.message || "Unable to update designation status.",
        "error",
      );
    } finally {
      setStatusUpdating(false);
    }
  }

  const columns = [
    { key: "designation_name", label: "Designation Name" },
    {
      key: "department_id",
      label: "Department",
      render: (row) => departmentMap.get(row.department_id) || "—",
    },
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
          <h1>Designations</h1>
          <p className="page-subtitle">
            Define job titles and associate them with departments.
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
            + Add Designation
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
            placeholder="Search designations..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter designations by status"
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
          emptyTitle="No designations found"
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={setPage}
        />
      </div>

      <Modal
        isOpen={formOpen}
        title={editing ? "Edit Designation" : "Add Designation"}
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
              form="designation-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="designation-form" className="form-grid" onSubmit={handleSave}>
          {formError && (
            <div className="form-field full-width">
              <ErrorMessage message={formError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="desig-name">Designation Name *</label>
            <input
              id="desig-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={form.designation_name}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  designation_name: e.target.value,
                }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="desig-dept">Department (optional)</label>
            <select
              id="desig-dept"
              value={form.department_id}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, department_id: e.target.value }))
              }
            >
              <option value="">No department</option>
              {departments.map((dept) => {
                const id = getRecordId(dept);
                return (
                  <option key={id} value={id}>
                    {dept.department_name}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="form-field full-width">
            <label htmlFor="desig-desc">Description</label>
            <textarea
              id="desig-desc"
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
        title="Update Designation Status"
        message={`Mark "${statusTarget?.designation_name || ""}" as ${statusTarget?.status === "active" ? "inactive" : "active"}?`}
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

export default Designations;

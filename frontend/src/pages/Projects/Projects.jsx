import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { getEmployees } from "../../services/employeeService";
import {
  createProject,
  getProjects,
  updateProject,
  updateProjectStatus,
} from "../../services/projectService";
import {
  formatDate,
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;
const PROJECT_STATUSES = ["planned", "active", "completed", "archived"];

function Projects({ onNotify }) {
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewing, setViewing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    owner_id: "",
    member_ids: [],
    start_date: "",
    due_date: "",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const [projRes, empRes] = await Promise.allSettled([
      getProjects({ skip: 0, limit: 100 }),
      getEmployees({ skip: 0, limit: 100 }),
    ]);

    if (projRes.status === "fulfilled") {
      setProjects(normalizeList(projRes.value));
    } else {
      setError(projRes.reason?.message || "Unable to load projects.");
    }

    if (empRes.status === "fulfilled") {
      setEmployees(normalizeList(empRes.value));
    }

    setLoading(false);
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

  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const ownerName = employeeMap.get(item.owner_id) || "";
      return [item.name, item.description, ownerName, item.status]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [projects, search, statusFilter, employeeMap]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      description: "",
      owner_id: employees[0] ? getRecordId(employees[0]) : "",
      member_ids: [],
      start_date: "",
      due_date: "",
    });
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      name: item.name || "",
      description: item.description || "",
      owner_id: item.owner_id || "",
      member_ids: Array.isArray(item.member_ids) ? item.member_ids : [],
      start_date: item.start_date ? String(item.start_date).slice(0, 10) : "",
      due_date: item.due_date ? String(item.due_date).slice(0, 10) : "",
    });
    setFormError("");
    setFormOpen(true);
  }

  function toggleMember(empId) {
    setForm((prev) => {
      const exists = prev.member_ids.includes(empId);
      return {
        ...prev,
        member_ids: exists
          ? prev.member_ids.filter((id) => id !== empId)
          : [...prev.member_ids, empId],
      };
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    if (form.name.trim().length < 2) {
      setFormError("Project name must be at least 2 characters.");
      return;
    }
    if (!form.owner_id) {
      setFormError("Please select a project owner.");
      return;
    }
    if (form.start_date && form.due_date && form.due_date < form.start_date) {
      setFormError("Due date cannot be before start date.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        owner_id: form.owner_id,
        member_ids: form.member_ids,
        start_date: form.start_date || null,
        due_date: form.due_date || null,
      };
      if (editing) {
        await updateProject(getRecordId(editing), payload);
        onNotify?.("Project updated.", "success");
      } else {
        await createProject(payload);
        onNotify?.("Project created.", "success");
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Unable to save project.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(project, nextStatus) {
    try {
      await updateProjectStatus(getRecordId(project), nextStatus);
      onNotify?.(`Project status updated to ${nextStatus}.`, "success");
      await loadData();
    } catch (err) {
      onNotify?.(err.message || "Unable to update project status.", "error");
    }
  }

  const columns = [
    { key: "name", label: "Project Name" },
    {
      key: "owner_id",
      label: "Owner",
      render: (row) => employeeMap.get(row.owner_id) || row.owner_id,
    },
    {
      key: "member_ids",
      label: "Members",
      render: (row) =>
        Array.isArray(row.member_ids) ? row.member_ids.length : 0,
    },
    {
      key: "start_date",
      label: "Start Date",
      render: (row) => formatDate(row.start_date),
    },
    {
      key: "due_date",
      label: "Due Date",
      render: (row) => formatDate(row.due_date),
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
          <select
            className="filter-select"
            style={{ padding: "5px 8px", fontSize: 12 }}
            value={row.status}
            onChange={(e) => handleStatusChange(row, e.target.value)}
            aria-label={`Change status for ${row.name}`}
          >
            {PROJECT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p className="page-subtitle">
            Manage organization projects, owners, members, and timelines.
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
            + Add Project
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
            placeholder="Search projects..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter projects by status"
            >
              <option value="all">All statuses</option>
              {PROJECT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle="No projects found"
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
        title="Project Details"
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
            <div className="detail-item">
              <span className="detail-label">Project Name</span>
              <span className="detail-value">{viewing.name}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Status</span>
              <span className="detail-value">
                <StatusBadge status={viewing.status} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Owner</span>
              <span className="detail-value">
                {employeeMap.get(viewing.owner_id) || viewing.owner_id}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Timeline</span>
              <span className="detail-value">
                {formatDate(viewing.start_date)} →{" "}
                {formatDate(viewing.due_date)}
              </span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Members</span>
              <span className="detail-value">
                {Array.isArray(viewing.member_ids) &&
                viewing.member_ids.length > 0
                  ? viewing.member_ids
                      .map((id) => employeeMap.get(id) || id)
                      .join(", ")
                  : "No members assigned"}
              </span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Description</span>
              <span className="detail-value">{viewing.description || "—"}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={formOpen}
        title={editing ? "Edit Project" : "Add Project"}
        size="lg"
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
              form="project-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="project-form" className="form-grid" onSubmit={handleSave}>
          {formError && (
            <div className="form-field full-width">
              <ErrorMessage message={formError} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="proj-name">Project Name *</label>
            <input
              id="proj-name"
              type="text"
              required
              minLength={2}
              maxLength={150}
              value={form.name}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, name: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="proj-owner">Owner *</label>
            <select
              id="proj-owner"
              required
              value={form.owner_id}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, owner_id: e.target.value }))
              }
            >
              <option value="">Select owner</option>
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
            <label htmlFor="proj-start">Start Date</label>
            <input
              id="proj-start"
              type="date"
              value={form.start_date}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, start_date: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="proj-due">Due Date</label>
            <input
              id="proj-due"
              type="date"
              value={form.due_date}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, due_date: e.target.value }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="proj-desc">Description</label>
            <textarea
              id="proj-desc"
              rows={2}
              maxLength={1000}
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label>Team Members</label>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                maxHeight: 140,
                overflowY: "auto",
                padding: 10,
                border: "1px solid #dce1eb",
                borderRadius: 9,
              }}
            >
              {employees.map((emp) => {
                const id = getRecordId(emp);
                return (
                  <label
                    key={id}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ width: "auto" }}
                      checked={form.member_ids.includes(id)}
                      onChange={() => toggleMember(id)}
                    />
                    {emp.employee_code}
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default Projects;

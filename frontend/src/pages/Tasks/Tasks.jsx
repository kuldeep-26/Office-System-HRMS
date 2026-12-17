import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import { getEmployees } from "../../services/employeeService";
import { getProjects } from "../../services/projectService";
import {
  createTask,
  getTasks,
  updateTask,
  updateTaskStatus,
} from "../../services/taskService";
import {
  formatDate,
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;
const TASK_STATUSES = ["todo", "in_progress", "completed", "cancelled"];
const TASK_PRIORITIES = ["low", "medium", "high", "urgent"];

function Tasks({ onNotify, onTasksChanged }) {
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewing, setViewing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    project_id: "",
    assignee_id: "",
    due_date: "",
    priority: "medium",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const [taskRes, projRes, empRes] = await Promise.allSettled([
      getTasks({ skip: 0, limit: 100 }),
      getProjects({ skip: 0, limit: 100 }),
      getEmployees({ skip: 0, limit: 100 }),
    ]);

    if (taskRes.status === "fulfilled") {
      setTasks(normalizeList(taskRes.value));
    } else {
      setError(taskRes.reason?.message || "Unable to load tasks.");
    }

    if (projRes.status === "fulfilled") {
      setProjects(normalizeList(projRes.value));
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

  const projectMap = useMemo(
    () => toLookupMap(projects, "name"),
    [projects],
  );
  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (priorityFilter !== "all" && item.priority !== priorityFilter)
        return false;
      if (assigneeFilter !== "all" && item.assignee_id !== assigneeFilter)
        return false;
      if (!q) return true;
      const projName = projectMap.get(item.project_id) || "";
      const empName = employeeMap.get(item.assignee_id) || "";
      return [item.title, item.description, projName, empName, item.priority]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [
    tasks,
    search,
    statusFilter,
    priorityFilter,
    assigneeFilter,
    projectMap,
    employeeMap,
  ]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  function openCreate() {
    setEditing(null);
    setForm({
      title: "",
      description: "",
      project_id: projects[0] ? getRecordId(projects[0]) : "",
      assignee_id: employees[0] ? getRecordId(employees[0]) : "",
      due_date: "",
      priority: "medium",
    });
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      title: item.title || "",
      description: item.description || "",
      project_id: item.project_id || "",
      assignee_id: item.assignee_id || "",
      due_date: item.due_date ? String(item.due_date).slice(0, 10) : "",
      priority: item.priority || "medium",
    });
    setFormError("");
    setFormOpen(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    if (form.title.trim().length < 2) {
      setFormError("Task title must be at least 2 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        await updateTask(getRecordId(editing), {
          title: form.title.trim(),
          description: form.description.trim() || null,
          assignee_id: form.assignee_id,
          due_date: form.due_date,
          priority: form.priority,
        });
        onNotify?.("Task updated.", "success");
      } else {
        await createTask({
          title: form.title.trim(),
          description: form.description.trim() || null,
          project_id: form.project_id,
          assignee_id: form.assignee_id,
          due_date: form.due_date,
          priority: form.priority,
        });
        onNotify?.("Task created.", "success");
      }
      setFormOpen(false);
      await loadData();
      onTasksChanged?.();
    } catch (err) {
      setFormError(err.message || "Unable to save task.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(task, nextStatus) {
    try {
      await updateTaskStatus(getRecordId(task), nextStatus);
      onNotify?.(`Task status updated to ${nextStatus}.`, "success");
      await loadData();
      onTasksChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Unable to update task status.", "error");
    }
  }

  const columns = [
    { key: "title", label: "Title" },
    {
      key: "project_id",
      label: "Project",
      render: (row) => projectMap.get(row.project_id) || row.project_id,
    },
    {
      key: "assignee_id",
      label: "Assignee",
      render: (row) => employeeMap.get(row.assignee_id) || row.assignee_id,
    },
    {
      key: "due_date",
      label: "Due Date",
      render: (row) => formatDate(row.due_date),
    },
    {
      key: "priority",
      label: "Priority",
      render: (row) => <StatusBadge status={row.priority} />,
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
            aria-label={`Change status for ${row.title}`}
          >
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replaceAll("_", " ")}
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
          <h1>Tasks</h1>
          <p className="page-subtitle">
            Assign work, track priorities, and update task statuses.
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
            + Add Task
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
            placeholder="Search tasks by title, project, assignee..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter tasks by status"
            >
              <option value="all">All statuses</option>
              {TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st.replaceAll("_", " ")}
                </option>
              ))}
            </select>

            <select
              className="filter-select"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter tasks by priority"
            >
              <option value="all">All priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              className="filter-select"
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter tasks by assignee"
            >
              <option value="all">All assignees</option>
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
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle="No tasks found"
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
        title="Task Details"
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
              <span className="detail-label">Title</span>
              <span className="detail-value">{viewing.title}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Status</span>
              <span className="detail-value">
                <StatusBadge status={viewing.status} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Project</span>
              <span className="detail-value">
                {projectMap.get(viewing.project_id) || viewing.project_id}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Assignee</span>
              <span className="detail-value">
                {employeeMap.get(viewing.assignee_id) || viewing.assignee_id}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Priority</span>
              <span className="detail-value">
                <StatusBadge status={viewing.priority} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Due Date</span>
              <span className="detail-value">
                {formatDate(viewing.due_date)}
              </span>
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
        title={editing ? "Edit Task" : "Add Task"}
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
              form="task-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="task-form" className="form-grid" onSubmit={handleSave}>
          {formError && (
            <div className="form-field full-width">
              <ErrorMessage message={formError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="task-title">Title *</label>
            <input
              id="task-title"
              type="text"
              required
              minLength={2}
              maxLength={150}
              value={form.title}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, title: e.target.value }))
              }
            />
          </div>
          {!editing && (
            <div className="form-field">
              <label htmlFor="task-project">Project *</label>
              <select
                id="task-project"
                required
                value={form.project_id}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, project_id: e.target.value }))
                }
              >
                <option value="">Select project</option>
                {projects.map((proj) => {
                  const id = getRecordId(proj);
                  return (
                    <option key={id} value={id}>
                      {proj.name}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
          <div className="form-field">
            <label htmlFor="task-assignee">Assignee *</label>
            <select
              id="task-assignee"
              required
              value={form.assignee_id}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, assignee_id: e.target.value }))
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
            <label htmlFor="task-due">Due Date *</label>
            <input
              id="task-due"
              type="date"
              required
              value={form.due_date}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, due_date: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="task-priority">Priority *</label>
            <select
              id="task-priority"
              value={form.priority}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, priority: e.target.value }))
              }
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field full-width">
            <label htmlFor="task-desc">Description</label>
            <textarea
              id="task-desc"
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default Tasks;

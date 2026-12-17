import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import EmployeeForm from "./EmployeeForm";
import EmployeeDetails from "./EmployeeDetails";
import {
  createEmployee,
  getEmployees,
  updateEmployee,
  updateEmployeeStatus,
} from "../../services/employeeService";
import { getDepartments } from "../../services/departmentService";
import { getDesignations } from "../../services/designationService";
import { getBranches } from "../../services/branchService";
import {
  formatDate,
  getRecordId,
  normalizeList,
  paginateItems,
  toLookupMap,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Employees({ onNotify, onEmployeeChanged }) {
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [branches, setBranches] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [empRes, deptRes, desigRes, branchRes] = await Promise.allSettled([
        getEmployees({ skip: 0, limit: 100 }),
        getDepartments({ skip: 0, limit: 100 }),
        getDesignations({ skip: 0, limit: 100 }),
        getBranches({ skip: 0, limit: 100 }),
      ]);

      if (empRes.status === "rejected") {
        throw empRes.reason;
      }

      setEmployees(normalizeList(empRes.value));
      setDepartments(
        deptRes.status === "fulfilled" ? normalizeList(deptRes.value) : [],
      );
      setDesignations(
        desigRes.status === "fulfilled" ? normalizeList(desigRes.value) : [],
      );
      setBranches(
        branchRes.status === "fulfilled" ? normalizeList(branchRes.value) : [],
      );
    } catch (err) {
      setError(err.message || "Unable to load employees.");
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
  const designationMap = useMemo(
    () => toLookupMap(designations, "designation_name"),
    [designations],
  );
  const branchMap = useMemo(
    () => toLookupMap(branches, "branch_name"),
    [branches],
  );
  const employeeMap = useMemo(
    () => toLookupMap(employees, "employee_code"),
    [employees],
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      if (typeFilter !== "all" && emp.employment_type !== typeFilter)
        return false;
      if (
        departmentFilter !== "all" &&
        emp.department_id !== departmentFilter
      ) {
        return false;
      }
      if (!q) return true;
      const deptName = departmentMap.get(emp.department_id) || "";
      const desigName = designationMap.get(emp.designation_id) || "";
      const branchName = branchMap.get(emp.branch_id) || "";
      return [
        emp.employee_code,
        emp.phone_number,
        emp.employment_type,
        deptName,
        desigName,
        branchName,
        getRecordId(emp),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [
    employees,
    search,
    statusFilter,
    typeFilter,
    departmentFilter,
    departmentMap,
    designationMap,
    branchMap,
  ]);

  const paginatedEmployees = useMemo(
    () => paginateItems(filteredEmployees, page, PAGE_SIZE),
    [filteredEmployees, page],
  );

  async function handleSaveEmployee(payload) {
    setFormError("");
    setIsSubmitting(true);
    try {
      if (editingEmployee) {
        await updateEmployee(getRecordId(editingEmployee), payload);
        onNotify?.("Employee updated successfully.", "success");
      } else {
        await createEmployee(payload);
        onNotify?.("Employee created successfully.", "success");
      }
      setFormOpen(false);
      setEditingEmployee(null);
      await loadData();
      onEmployeeChanged?.();
    } catch (err) {
      setFormError(err.message || "Unable to save employee.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmStatusToggle() {
    if (!statusTarget) return;
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === "active" ? "inactive" : "active";
    try {
      await updateEmployeeStatus(getRecordId(statusTarget), nextStatus);
      onNotify?.(
        `Employee ${statusTarget.employee_code} marked ${nextStatus}.`,
        "success",
      );
      setStatusTarget(null);
      await loadData();
      onEmployeeChanged?.();
    } catch (err) {
      onNotify?.(err.message || "Unable to update employee status.", "error");
    } finally {
      setStatusUpdating(false);
    }
  }

  const columns = [
    { key: "employee_code", label: "Code" },
    {
      key: "department_id",
      label: "Department",
      render: (row) => departmentMap.get(row.department_id) || "—",
    },
    {
      key: "designation_id",
      label: "Designation",
      render: (row) => designationMap.get(row.designation_id) || "—",
    },
    {
      key: "branch_id",
      label: "Branch",
      render: (row) => branchMap.get(row.branch_id) || "—",
    },
    {
      key: "employment_type",
      label: "Type",
      render: (row) =>
        row.employment_type ? row.employment_type.replaceAll("_", " ") : "—",
    },
    {
      key: "joining_date",
      label: "Joining Date",
      render: (row) => formatDate(row.joining_date),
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
            onClick={() => setViewingEmployee(row)}
          >
            View
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setEditingEmployee(row);
              setFormError("");
              setFormOpen(true);
            }}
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
          <h1>Employees</h1>
          <p className="page-subtitle">
            Manage employee profiles, assignments, and active status.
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
            className="btn btn-primary"
            onClick={() => {
              setEditingEmployee(null);
              setFormError("");
              setFormOpen(true);
            }}
          >
            + Add Employee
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
            placeholder="Search by code, department, phone..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              className="filter-select"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by employment type"
            >
              <option value="all">All types</option>
              <option value="full_time">Full time</option>
              <option value="part_time">Part time</option>
              <option value="contract">Contract</option>
              <option value="intern">Intern</option>
            </select>

            <select
              className="filter-select"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by department"
            >
              <option value="all">All departments</option>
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
        </div>

        <DataTable
          columns={columns}
          rows={paginatedEmployees}
          loading={loading}
          emptyTitle="No employees found"
          emptyDescription="Add an employee or adjust your search and filters."
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filteredEmployees.length}
          onPageChange={setPage}
        />
      </div>

      {formOpen && (
        <EmployeeForm
          key={editingEmployee ? getRecordId(editingEmployee) : "new"}
          isOpen={formOpen}
          employee={editingEmployee}
          departments={departments}
          designations={designations}
          branches={branches}
          employees={employees}
          isSubmitting={isSubmitting}
          serverError={formError}
          onClose={() => {
            setFormOpen(false);
            setEditingEmployee(null);
          }}
          onSubmit={handleSaveEmployee}
        />
      )}

      <EmployeeDetails
        isOpen={Boolean(viewingEmployee)}
        employee={viewingEmployee}
        departmentMap={departmentMap}
        designationMap={designationMap}
        branchMap={branchMap}
        employeeMap={employeeMap}
        onClose={() => setViewingEmployee(null)}
        onEdit={(emp) => {
          setEditingEmployee(emp);
          setFormError("");
          setFormOpen(true);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title="Update Employee Status"
        message={`Are you sure you want to mark employee ${statusTarget?.employee_code || ""} as ${statusTarget?.status === "active" ? "inactive" : "active"}?`}
        confirmLabel={
          statusTarget?.status === "active" ? "Deactivate" : "Activate"
        }
        confirmVariant={
          statusTarget?.status === "active" ? "danger" : "success"
        }
        isLoading={statusUpdating}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

export default Employees;

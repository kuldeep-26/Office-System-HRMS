import { useEffect, useState } from "react";

import {
  Users,
  UserCheck,
  UserX,
  ShieldCheck,
  UserPlus,
  RefreshCw,
  Eye,
  Pencil,
  KeyRound,
  Mail,
  Power,
  ListFilter,
} from "lucide-react";

import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import ConfirmDialog from "../../components/common/ConfirmDialog";

import EmployeeForm from "./EmployeeForm";
import EmployeeDetails from "./EmployeeDetails";
import EmployeeAccountForm from "./EmployeeAccountForm";

import {
  createEmployee,
  createEmployeeAccount,
  updateEmployee,
  updateEmployeeStatus,
  sendEmployeeResetEmail,
} from "../../services/employeeService";

import {
  loadEmployeeDirectory,
} from "../../services/employeeDirectoryService";

import {
  formatDate,
  getRecordId,
  toLookupMap,
} from "../../utils/formatters";

import "./employees.css";

const EMPTY_DIRECTORY = {
  employees: [],
  departments: [],
  designations: [],
  branches: [],
};

const INITIAL_FILTERS = {
  search: "",
  status: "all",
  department: "all",
  branch: "all",
  type: "all",
  sort: "code",
};

function displayName(employee) {
  return (
    employee.full_name?.trim() ||
    employee.employee_code ||
    "Unnamed employee"
  );
}

function initials(employee) {
  return displayName(employee)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function Filter({
  label,
  value,
  options,
  onChange,
}) {
  return (
    <label className="em-filter">
      <span>{label}</span>

      <select
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
          >
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
  danger = false,
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={
        `em-icon-button ${danger ? "danger" : ""}`
      }
      onClick={onClick}
    >
      <Icon size={16} />
    </button>
  );
}

export default function Employees({
  onNotify,
  onEmployeeChanged,
  user,
}) {
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(null);

  const [filters, setFilters] =
    useState(INITIAL_FILTERS);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    loadEmployeeDirectory(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setSnapshot({
            version,
            data,
            error: "",
          });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setSnapshot({
            version,
            data: EMPTY_DIRECTORY,
            error:
              error.message ||
              "Unable to load employees.",
          });
        }
      });

    return () => controller.abort();
  }, [version]);

  const loading =
    !snapshot || snapshot.version !== version;

  const directory = loading
    ? EMPTY_DIRECTORY
    : snapshot.data;

  const error = loading ? "" : snapshot.error;

  const {
    employees,
    departments,
    designations,
    branches,
  } = directory;

  const departmentMap = toLookupMap(
    departments,
    "department_name",
  );

  const designationMap = toLookupMap(
    designations,
    "designation_name",
  );

  const branchMap = toLookupMap(
    branches,
    "branch_name",
  );

  const employeeMap = new Map(
    employees.map((employee) => [
      getRecordId(employee),
      displayName(employee),
    ]),
  );

  function refresh() {
    setVersion((previous) => previous + 1);
  }

  function changeFilter(key, value) {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
    }));

    setPage(1);
  }

  function clearFilters() {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  }

  function openDialog(kind, employee = null) {
    setFormError("");
    setDialog({ kind, employee });
  }

  function closeDialog() {
    if (!saving) {
      setDialog(null);
      setFormError("");
    }
  }

  const query = filters.search.trim().toLowerCase();

  const filtered = employees
    .filter((employee) => {
      if (
        filters.status !== "all" &&
        employee.status !== filters.status
      ) {
        return false;
      }

      if (
        filters.department !== "all" &&
        employee.department_id !== filters.department
      ) {
        return false;
      }

      if (
        filters.branch !== "all" &&
        employee.branch_id !== filters.branch
      ) {
        return false;
      }

      if (
        filters.type !== "all" &&
        employee.employment_type !== filters.type
      ) {
        return false;
      }

      if (!query) return true;

      return [
        employee.full_name,
        employee.employee_code,
        employee.phone_number,
        departmentMap.get(employee.department_id),
        designationMap.get(employee.designation_id),
        branchMap.get(employee.branch_id),
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(query),
        );
    })
    .sort((a, b) => {
      if (filters.sort === "name") {
        return displayName(a).localeCompare(
          displayName(b),
        );
      }

      if (filters.sort === "joining") {
        return String(b.joining_date || "")
          .localeCompare(String(a.joining_date || ""));
      }

      return String(a.employee_code || "")
        .localeCompare(
          String(b.employee_code || ""),
          undefined,
          { numeric: true },
        );
    });

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / pageSize),
  );

  const currentPage = Math.min(page, totalPages);

  const visibleEmployees = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const stats = [
    {
      label: "Total employees",
      value: employees.length,
      icon: Users,
      color: "indigo",
    },
    {
      label: "Active employees",
      value: employees.filter(
        (item) => item.status === "active",
      ).length,
      icon: UserCheck,
      color: "green",
    },
    {
      label: "Inactive employees",
      value: employees.filter(
        (item) => item.status === "inactive",
      ).length,
      icon: UserX,
      color: "amber",
    },
    {
      label: "Linked accounts",
      value: employees.filter(
        (item) => item.user_id,
      ).length,
      icon: ShieldCheck,
      color: "purple",
    },
  ];

  async function handleSaveEmployee(payload) {
    setSaving(true);
    setFormError("");

    try {
      if (dialog?.employee) {
        await updateEmployee(
          getRecordId(dialog.employee),
          payload,
        );
      } else {
        await createEmployee(payload);
      }

      onNotify?.(
        dialog?.employee
          ? "Employee updated successfully."
          : "Employee created successfully.",
        "success",
      );

      setDialog(null);
      setPage(1);
      refresh();
      onEmployeeChanged?.();
    } catch (error) {
      setFormError(
        error.message || "Unable to save employee.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange() {
    if (!dialog?.employee) return;

    const employee = dialog.employee;

    const nextStatus =
      employee.status === "active"
        ? "inactive"
        : "active";

    setSaving(true);

    try {
      await updateEmployeeStatus(
        getRecordId(employee),
        nextStatus,
      );

      onNotify?.(
        `${employee.employee_code} marked ${nextStatus}.`,
        "success",
      );

      setDialog(null);
      refresh();
      onEmployeeChanged?.();
    } catch (error) {
      onNotify?.(
        error.message ||
          "Unable to update employee status.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  const canAssist = user?.role_names?.some(
    (role) => ["org_admin", "hr_manager"].includes(role),
  );

  function canReset(employee) {
    return Boolean(
      canAssist && employee?.user_id && employee.status === "active",
    );
  }

  async function handleEmployeeReset() {
    if (!dialog?.employee || !canReset(dialog.employee) || saving) return;
    setSaving(true);
    try {
      const result = await sendEmployeeResetEmail(getRecordId(dialog.employee));
      onNotify?.(result.message || "Password reset requested.", "success");
      setDialog(null);
    } catch (error) {
      onNotify?.(error.message || "Unable to request password reset.", "error");
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    {
      key: "employee",
      label: "Employee",
      render: (employee) => (
        <div className="em-identity">
          <div className="em-avatar">
            {initials(employee)}
          </div>

          <div>
            <strong>{displayName(employee)}</strong>

            <span>{employee.employee_code}</span>
          </div>
        </div>
      ),
    },
    {
      key: "department",
      label: "Department",
      render: (employee) => (
        <div className="em-cell-stack">
          <strong>
            {departmentMap.get(
              employee.department_id,
            ) || "Unassigned"}
          </strong>

          <span>
            {designationMap.get(
              employee.designation_id,
            ) || "No designation"}
          </span>
        </div>
      ),
    },
    {
      key: "branch",
      label: "Branch",
      render: (employee) =>
        branchMap.get(employee.branch_id) || "—",
    },
    {
      key: "employment_type",
      label: "Employment",
      render: (employee) => (
        <span className="em-employment-type">
          {employee.employment_type
            ?.replaceAll("_", " ") || "—"}
        </span>
      ),
    },
    {
      key: "joining_date",
      label: "Joined",
      render: (employee) =>
        formatDate(employee.joining_date),
    },
    {
      key: "status",
      label: "Status",
      render: (employee) => (
        <StatusBadge status={employee.status} />
      ),
    },
    {
      key: "account",
      label: "Login",
      render: (employee) => (
        <span className={
          `em-account ${employee.user_id ? "linked" : ""}`
        }>
          <ShieldCheck size={14} />

          {employee.user_id
            ? "Linked"
            : "Not linked"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (employee) => (
        <div className="em-row-actions">
          <IconButton
            icon={Eye}
            label="View employee"
            onClick={() =>
              openDialog("view", employee)
            }
          />

          <IconButton
            icon={Pencil}
            label="Edit employee"
            onClick={() =>
              openDialog("form", employee)
            }
          />

          {!employee.user_id &&
            employee.status === "active" && (
              <IconButton
                icon={KeyRound}
                label="Create employee login"
                onClick={() =>
                  openDialog("account", employee)
                }
              />
            )}

          {canReset(employee) && (
            <IconButton
              icon={Mail}
              label="Send password reset email"
              onClick={() => openDialog("reset", employee)}
            />
          )}

          <IconButton
            icon={Power}
            label={
              employee.status === "active"
                ? "Deactivate employee"
                : "Activate employee"
            }
            danger={employee.status === "active"}
            onClick={() =>
              openDialog("status", employee)
            }
          />
        </div>
      ),
    },
  ];

  return (
    <div className="page-section em-directory">
      <div className="page-header">
        <div>
          <h1>Employees</h1>

          <p className="page-subtitle">
            Manage employee profiles, assignments
            and account access.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw
              size={16}
              className={loading ? "em-spin" : ""}
            />

            Refresh
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || Boolean(error)}
            onClick={() => openDialog("form")}
          >
            <UserPlus size={18} />
            Add employee
          </button>
        </div>
      </div>

      <div className="em-stats">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <article
              className="em-stat"
              key={stat.label}
            >
              <div
                className={`em-stat-icon ${stat.color}`}
              >
                <Icon size={21} />
              </div>

              <span>{stat.label}</span>

              <strong>
                {loading || error ? "—" : stat.value}
              </strong>
            </article>
          );
        })}
      </div>

      <ErrorMessage
        message={error}
        onRetry={refresh}
      />

      {!error && (
        <div className="em-panel">
          <div className="em-panel-heading">
            <div>
              <h2>Employee directory</h2>

              <p>
                {loading
                  ? "Loading employees..."
                  : `${filtered.length} employees found`}
              </p>
            </div>

            <SearchBar
              value={filters.search}
              onChange={(value) =>
                changeFilter("search", value)
              }
              placeholder="Search employees..."
            />
          </div>

          <div className="em-filters">
            <Filter
              label="Status"
              value={filters.status}
              onChange={(value) =>
                changeFilter("status", value)
              }
              options={[
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
              ]}
            />

            <Filter
              label="Department"
              value={filters.department}
              onChange={(value) =>
                changeFilter("department", value)
              }
              options={[
                {
                  value: "all",
                  label: "All departments",
                },
                ...departments.map((item) => ({
                  value: getRecordId(item),
                  label: item.department_name,
                })),
              ]}
            />

            <Filter
              label="Branch"
              value={filters.branch}
              onChange={(value) =>
                changeFilter("branch", value)
              }
              options={[
                {
                  value: "all",
                  label: "All branches",
                },
                ...branches.map((item) => ({
                  value: getRecordId(item),
                  label: item.branch_name,
                })),
              ]}
            />

            <Filter
              label="Employment type"
              value={filters.type}
              onChange={(value) =>
                changeFilter("type", value)
              }
              options={[
                { value: "all", label: "All types" },
                { value: "full_time", label: "Full time" },
                { value: "part_time", label: "Part time" },
                { value: "contract", label: "Contract" },
                { value: "intern", label: "Intern" },
              ]}
            />

            <Filter
              label="Sort by"
              value={filters.sort}
              onChange={(value) =>
                changeFilter("sort", value)
              }
              options={[
                {
                  value: "code",
                  label: "Employee code",
                },
                {
                  value: "name",
                  label: "Employee name",
                },
                {
                  value: "joining",
                  label: "Recently joined",
                },
              ]}
            />

            <button
              className="em-clear-filters"
              type="button"
              onClick={clearFilters}
            >
              <ListFilter size={15} />
              Clear filters
            </button>
          </div>

          <DataTable
            columns={columns}
            rows={visibleEmployees}
            loading={loading}
            emptyTitle="No employees found"
            emptyDescription={
              "Try different filters or add an employee."
            }
          />

          {!loading && (
            <div className="em-pagination">
              <label>
                Rows per page

                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(
                      Number(event.target.value),
                    );
                    setPage(1);
                  }}
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </label>

              <Pagination
                page={currentPage}
                pageSize={pageSize}
                total={filtered.length}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      )}

      {dialog?.kind === "form" && (
        <EmployeeForm
          key={
            getRecordId(dialog.employee) || "new"
          }
          isOpen
          employee={dialog.employee}
          employees={employees}
          departments={departments}
          designations={designations}
          branches={branches}
          isSubmitting={saving}
          serverError={formError}
          onClose={closeDialog}
          onSubmit={handleSaveEmployee}
        />
      )}

      {dialog?.kind === "view" && (
        <EmployeeDetails
          isOpen
          employee={dialog.employee}
          departmentMap={departmentMap}
          designationMap={designationMap}
          branchMap={branchMap}
          employeeMap={employeeMap}
          onClose={closeDialog}
          onResetPassword={canReset(dialog.employee) ? (employee) => openDialog("reset", employee) : undefined}
          onEdit={(employee) =>
            openDialog("form", employee)
          }
        />
      )}

      {dialog?.kind === "account" && (
        <EmployeeAccountForm
          employee={dialog.employee}
          onClose={closeDialog}
          onSubmit={async (payload) => {
            await createEmployeeAccount(
              getRecordId(dialog.employee),
              payload,
            );

            setDialog(null);
            refresh();

            onNotify?.(
              "Employee login created successfully.",
              "success",
            );
          }}
        />
      )}

      {dialog?.kind === "reset" && (
        <ConfirmDialog
          isOpen
          title="Send password reset email"
          message={<span style={{ color: "var(--text)" }}>Request a password reset email for {displayName(dialog.employee)} ({dialog.employee.employee_code})? The backend will send it to the registered login email if the account is eligible. The current password will not change until the employee completes recovery.</span>}
          confirmLabel="Send reset email"
          confirmVariant="primary"
          isLoading={saving}
          onConfirm={handleEmployeeReset}
          onCancel={closeDialog}
        />
      )}

      {dialog?.kind === "status" && (
        <ConfirmDialog
          isOpen
          title="Update employee status"
          message={
            `Mark ${displayName(dialog.employee)} as ${
              dialog.employee.status === "active"
                ? "inactive"
                : "active"
            }?`
          }
          confirmLabel={
            dialog.employee.status === "active"
              ? "Deactivate"
              : "Activate"
          }
          confirmVariant={
            dialog.employee.status === "active"
              ? "danger"
              : "success"
          }
          isLoading={saving}
          onConfirm={handleStatusChange}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
}
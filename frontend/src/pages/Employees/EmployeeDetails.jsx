import Modal from "../../components/common/Modal";
import StatusBadge from "../../components/common/StatusBadge";
import { formatDate } from "../../utils/formatters";

function EmployeeDetails({
  isOpen,
  employee,
  departmentMap,
  designationMap,
  branchMap,
  employeeMap,
  onClose,
  onEdit,
  onResetPassword,
}) {
  if (!employee) return null;

  return (
    <Modal
      isOpen={isOpen}
      title="Employee profile"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          {onResetPassword && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onResetPassword(employee)}
            >
              Send reset email
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose();
              onEdit(employee);
            }}
          >
            Edit Employee
          </button>
        </>
      }
    >
      <div className="em-profile-header">
        <div className="em-profile-avatar">
          {(employee.full_name || employee.employee_code)
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0])
            .join("")
            .toUpperCase()}
        </div>

        <div className="em-profile-information">
          <h2>
            {employee.full_name || employee.employee_code}
          </h2>

          <p>
            {employee.employee_code}

            {" · "}

            {designationMap.get(employee.designation_id)
              || "No designation"}
          </p>

          <StatusBadge status={employee.status} />
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-item">
          <span className="detail-label">Employee Code</span>
          <span className="detail-value">{employee.employee_code}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Status</span>
          <span className="detail-value">
            <StatusBadge status={employee.status} />
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Department</span>
          <span className="detail-value">
            {departmentMap.get(employee.department_id) ||
              employee.department_code || employee.department_id ||
              "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Designation</span>
          <span className="detail-value">
            {designationMap.get(employee.designation_id) ||
              employee.designation_code || employee.designation_id ||
              "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Branch</span>
          <span className="detail-value">
            {branchMap.get(employee.branch_id) || employee.branch_code || employee.branch_id || "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Employment Type</span>
          <span className="detail-value">
            {employee.employment_type
              ? employee.employment_type.replaceAll("_", " ")
              : "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Joining Date</span>
          <span className="detail-value">{formatDate(employee.joining_date)}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Date of Birth</span>
          <span className="detail-value">{formatDate(employee.date_of_birth)}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Gender</span>
          <span className="detail-value">
            {employee.gender ? employee.gender.replaceAll("_", " ") : "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Phone Number</span>
          <span className="detail-value">{employee.phone_number || "—"}</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Reporting Manager</span>
          <span className="detail-value">
            {employeeMap.get(employee.reporting_manager_id) ||
              employee.reporting_manager_id ||
              "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">
            Employee login
          </span>

          <span className="detail-value">
            {employee.user_id
              ? "Account linked"
              : "Not created"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Emergency Contact</span>
          <span className="detail-value">
            {employee.emergency_contact_name || "—"}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Emergency Phone</span>
          <span className="detail-value">
            {employee.emergency_contact_phone || "—"}
          </span>
        </div>
        <div className="detail-item full-width">
          <span className="detail-label">Address</span>
          <span className="detail-value">{employee.address || "—"}</span>
        </div>
      </div>
    </Modal>
  );
}

export default EmployeeDetails;

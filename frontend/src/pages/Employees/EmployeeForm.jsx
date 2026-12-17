import { useState } from "react";
import Modal from "../../components/common/Modal";
import ErrorMessage from "../../components/common/ErrorMessage";
import { getRecordId, isValidObjectId } from "../../utils/formatters";

const GENDER_OPTIONS = [
  { value: "", label: "Select gender" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
  { value: "other", label: "Other" },
];

const EMPLOYMENT_TYPE_OPTIONS = [
  { value: "", label: "Select employment type" },
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "contract", label: "Contract" },
  { value: "intern", label: "Intern" },
];

function buildInitialState(employee) {
  return {
    employee_code: employee?.employee_code || "",
    user_id: employee?.user_id || "",
    department_id: employee?.department_id || "",
    designation_id: employee?.designation_id || "",
    branch_id: employee?.branch_id || "",
    date_of_birth: employee?.date_of_birth || "",
    gender: employee?.gender || "",
    phone_number: employee?.phone_number || "",
    address: employee?.address || "",
    emergency_contact_name: employee?.emergency_contact_name || "",
    emergency_contact_phone: employee?.emergency_contact_phone || "",
    joining_date: employee?.joining_date || "",
    employment_type: employee?.employment_type || "",
    reporting_manager_id: employee?.reporting_manager_id || "",
  };
}

function EmployeeForm({
  isOpen,
  employee,
  departments,
  designations,
  branches,
  employees,
  isSubmitting,
  serverError,
  onClose,
  onSubmit,
}) {
  const isEdit = Boolean(employee);
  const [form, setForm] = useState(() => buildInitialState(employee));
  const [errors, setErrors] = useState({});

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  }

  function validate() {
    const next = {};
    const code = form.employee_code.trim();
    if (!code || code.length < 2 || code.length > 30) {
      next.employee_code = "Employee code must be between 2 and 30 characters.";
    }
    if (form.user_id.trim() && !isValidObjectId(form.user_id.trim())) {
      next.user_id = "User ID must be a valid 24-character ID.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!validate()) return;

    const payload = {
      employee_code: form.employee_code.trim(),
      user_id: form.user_id.trim() || null,
      department_id: form.department_id || null,
      designation_id: form.designation_id || null,
      branch_id: form.branch_id || null,
      date_of_birth: form.date_of_birth || null,
      gender: form.gender || null,
      phone_number: form.phone_number.trim() || null,
      address: form.address.trim() || null,
      emergency_contact_name: form.emergency_contact_name.trim() || null,
      emergency_contact_phone: form.emergency_contact_phone.trim() || null,
      joining_date: form.joining_date || null,
      employment_type: form.employment_type || null,
      reporting_manager_id: form.reporting_manager_id || null,
    };

    onSubmit(payload);
  }

  const currentId = getRecordId(employee);

  return (
    <Modal
      isOpen={isOpen}
      title={isEdit ? "Edit Employee" : "Add Employee"}
      size="lg"
      onClose={isSubmitting ? () => {} : onClose}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="employee-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "Saving..."
              : isEdit
                ? "Save Changes"
                : "Create Employee"}
          </button>
        </>
      }
    >
      <form id="employee-form" className="form-grid" onSubmit={handleSubmit}>
        {serverError && (
          <div className="form-field full-width">
            <ErrorMessage message={serverError} />
          </div>
        )}

        <div className="form-field">
          <label htmlFor="emp-code">Employee Code *</label>
          <input
            id="emp-code"
            type="text"
            value={form.employee_code}
            onChange={(e) => handleChange("employee_code", e.target.value)}
            placeholder="e.g. EMP001"
            required
          />
          {errors.employee_code && (
            <span className="form-field-error">{errors.employee_code}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="emp-type">Employment Type</label>
          <select
            id="emp-type"
            value={form.employment_type}
            onChange={(e) => handleChange("employment_type", e.target.value)}
          >
            {EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value || "empty"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="emp-dept">Department</label>
          <select
            id="emp-dept"
            value={form.department_id}
            onChange={(e) => handleChange("department_id", e.target.value)}
          >
            <option value="">Select department</option>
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

        <div className="form-field">
          <label htmlFor="emp-desig">Designation</label>
          <select
            id="emp-desig"
            value={form.designation_id}
            onChange={(e) => handleChange("designation_id", e.target.value)}
          >
            <option value="">Select designation</option>
            {designations.map((desig) => {
              const id = getRecordId(desig);
              return (
                <option key={id} value={id}>
                  {desig.designation_name}
                </option>
              );
            })}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="emp-branch">Branch</label>
          <select
            id="emp-branch"
            value={form.branch_id}
            onChange={(e) => handleChange("branch_id", e.target.value)}
          >
            <option value="">Select branch</option>
            {branches.map((branch) => {
              const id = getRecordId(branch);
              return (
                <option key={id} value={id}>
                  {branch.branch_name}
                </option>
              );
            })}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="emp-manager">Reporting Manager</label>
          <select
            id="emp-manager"
            value={form.reporting_manager_id}
            onChange={(e) =>
              handleChange("reporting_manager_id", e.target.value)
            }
          >
            <option value="">Select reporting manager</option>
            {employees
              .filter((item) => getRecordId(item) !== currentId)
              .map((item) => {
                const id = getRecordId(item);
                return (
                  <option key={id} value={id}>
                    {item.employee_code}
                  </option>
                );
              })}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="emp-joining">Joining Date</label>
          <input
            id="emp-joining"
            type="date"
            value={form.joining_date}
            onChange={(e) => handleChange("joining_date", e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="emp-dob">Date of Birth</label>
          <input
            id="emp-dob"
            type="date"
            value={form.date_of_birth}
            onChange={(e) => handleChange("date_of_birth", e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="emp-gender">Gender</label>
          <select
            id="emp-gender"
            value={form.gender}
            onChange={(e) => handleChange("gender", e.target.value)}
          >
            {GENDER_OPTIONS.map((opt) => (
              <option key={opt.value || "empty"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="emp-phone">Phone Number</label>
          <input
            id="emp-phone"
            type="text"
            maxLength={20}
            value={form.phone_number}
            onChange={(e) => handleChange("phone_number", e.target.value)}
            placeholder="+91 98765 43210"
          />
        </div>

        <div className="form-field">
          <label htmlFor="emp-em-name">Emergency Contact Name</label>
          <input
            id="emp-em-name"
            type="text"
            maxLength={100}
            value={form.emergency_contact_name}
            onChange={(e) =>
              handleChange("emergency_contact_name", e.target.value)
            }
          />
        </div>

        <div className="form-field">
          <label htmlFor="emp-em-phone">Emergency Contact Phone</label>
          <input
            id="emp-em-phone"
            type="text"
            maxLength={20}
            value={form.emergency_contact_phone}
            onChange={(e) =>
              handleChange("emergency_contact_phone", e.target.value)
            }
          />
        </div>

        <div className="form-field">
          <label htmlFor="emp-user-id">Linked User ID (optional)</label>
          <input
            id="emp-user-id"
            type="text"
            value={form.user_id}
            onChange={(e) => handleChange("user_id", e.target.value)}
            placeholder="24-char User ObjectId"
          />
          {errors.user_id && (
            <span className="form-field-error">{errors.user_id}</span>
          )}
        </div>

        <div className="form-field full-width">
          <label htmlFor="emp-address">Address</label>
          <textarea
            id="emp-address"
            rows={2}
            maxLength={500}
            value={form.address}
            onChange={(e) => handleChange("address", e.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}

export default EmployeeForm;

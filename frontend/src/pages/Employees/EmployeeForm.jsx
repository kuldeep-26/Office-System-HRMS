import { useState } from "react";

import {
  UserRound,
  BriefcaseBusiness,
  Phone,
  ShieldCheck,
  Save,
  UserPlus,
} from "lucide-react";

import Modal from "../../components/common/Modal";
import ErrorMessage from "../../components/common/ErrorMessage";
import { getRecordId } from "../../utils/formatters";

import "./employees.css";

const GENDER_OPTIONS = [
  { value: "", label: "Select gender" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non_binary", label: "Non-binary" },
  {
    value: "prefer_not_to_say",
    label: "Prefer not to say",
  },
  { value: "other", label: "Other" },
];

const EMPLOYMENT_TYPE_OPTIONS = [
  { value: "", label: "Select employment type" },
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "contract", label: "Contract" },
  { value: "intern", label: "Intern" },
];

const REFERENCE_FIELDS = [
  "department_id",
  "designation_id",
  "branch_id",
  "reporting_manager_id",
];

function buildInitialState(employee) {
  return {
    full_name: employee?.full_name || "",
    employee_code: employee?.employee_code || "",
    department_id: employee?.department_id || "",
    designation_id: employee?.designation_id || "",
    branch_id: employee?.branch_id || "",
    date_of_birth: employee?.date_of_birth || "",
    gender: employee?.gender || "",
    phone_number: employee?.phone_number || "",
    address: employee?.address || "",
    emergency_contact_name:
      employee?.emergency_contact_name || "",
    emergency_contact_phone:
      employee?.emergency_contact_phone || "",
    joining_date: employee?.joining_date || "",
    employment_type: employee?.employment_type || "",
    reporting_manager_id:
      employee?.reporting_manager_id || "",
  };
}

function buildOptions(
  records,
  labelKey,
  placeholder,
  selectedId,
) {
  const options = [
    {
      value: "",
      label: placeholder,
    },
  ];

  for (const record of records) {
    const id = getRecordId(record);

    if (!id) continue;

    const inactive =
      record.status === "inactive";

    if (inactive && id !== selectedId) {
      continue;
    }

    options.push({
      value: id,
      label: `${record[labelKey] || id}${
        inactive ? " (Inactive)" : ""
      }`,
      disabled: inactive,
    });
  }

  if (
    selectedId &&
    !options.some(
      (option) => option.value === selectedId,
    )
  ) {
    options.push({
      value: selectedId,
      label: "Previously assigned record",
      disabled: true,
    });
  }

  return options;
}

function FormSection({
  icon: Icon,
  title,
  description,
}) {
  return (
    <div className="form-field full-width em-form-section">
      <div className="em-form-section-content">
        <div className="em-form-section-icon">
          <Icon size={19} />
        </div>

        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
      </div>
    </div>
  );
}

function FormField({
  id,
  label,
  value,
  onChange,
  error,
  options,
  type = "text",
  placeholder,
  required = false,
  fullWidth = false,
  disabled = false,
  minLength,
  maxLength,
  autoComplete,
  rows = 3,
}) {
  const errorId = `${id}-error`;

  const commonProps = {
    id,
    name: id,
    value,
    disabled,
    required,
    "aria-invalid": Boolean(error),
    "aria-describedby":
      error ? errorId : undefined,
    onChange: (event) =>
      onChange(event.target.value),
  };

  return (
    <div
      className={`form-field ${
        fullWidth ? "full-width" : ""
      }`}
    >
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="em-required"> *</span>
        )}
      </label>

      {options ? (
        <select {...commonProps}>
          {options.map((option) => (
            <option
              key={option.value || "empty"}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea
          {...commonProps}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete={autoComplete}
        />
      ) : (
        <input
          {...commonProps}
          type={type}
          placeholder={placeholder}
          minLength={minLength}
          maxLength={maxLength}
          autoComplete={autoComplete}
        />
      )}

      {error && (
        <span
          id={errorId}
          className="form-field-error"
          role="alert"
        >
          {error}
        </span>
      )}
    </div>
  );
}

function EmployeeForm({
  isOpen,
  employee,
  departments = [],
  designations = [],
  branches = [],
  employees = [],
  isSubmitting = false,
  serverError,
  onClose,
  onSubmit,
}) {
  const isEdit = Boolean(employee);
  const currentId = getRecordId(employee);

  const [form, setForm] = useState(() =>
    buildInitialState(employee),
  );

  const [errors, setErrors] = useState({});

  function handleChange(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => {
      const updated = { ...previous };

      delete updated[field];

      if (field === "joining_date") {
        delete updated.date_of_birth;
      }

      return updated;
    });
  }

  function validate() {
    const next = {};

    const name = form.full_name.trim();
    const code = form.employee_code.trim();

    if (name.length < 2 || name.length > 100) {
      next.full_name =
        "Full name must be between 2 and 100 characters.";
    }

    if (code.length < 2 || code.length > 30) {
      next.employee_code =
        "Employee code must be between 2 and 30 characters.";
    }

    const duplicateEmployee = employees.some(
      (item) =>
        getRecordId(item) !== currentId &&
        String(item.employee_code || "")
          .trim()
          .toLowerCase() === code.toLowerCase(),
    );

    if (code && duplicateEmployee) {
      next.employee_code =
        "This employee code is already in use.";
    }

    if (form.date_of_birth) {
      const today = new Date();

      const localToday = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
      ].join("-");

      if (form.date_of_birth > localToday) {
        next.date_of_birth =
          "Date of birth cannot be in the future.";
      }

      if (
        form.joining_date &&
        form.date_of_birth > form.joining_date
      ) {
        next.date_of_birth =
          "Date of birth cannot be after the joining date.";
      }
    }

    if (
      currentId &&
      form.reporting_manager_id === currentId
    ) {
      next.reporting_manager_id =
        "An employee cannot report to themselves.";
    }

    if (form.phone_number.trim().length > 20) {
      next.phone_number =
        "Phone number cannot exceed 20 characters.";
    }

    if (
      form.emergency_contact_phone.trim().length > 20
    ) {
      next.emergency_contact_phone =
        "Phone number cannot exceed 20 characters.";
    }

    if (
      form.emergency_contact_name.trim().length > 100
    ) {
      next.emergency_contact_name =
        "Contact name cannot exceed 100 characters.";
    }

    if (form.address.trim().length > 500) {
      next.address =
        "Address cannot exceed 500 characters.";
    }

    setErrors(next);

    return Object.keys(next).length === 0;
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (isSubmitting || !validate()) {
      return;
    }

    const payload = {
      full_name: form.full_name.trim(),
      employee_code: form.employee_code.trim(),

      department_id:
        form.department_id || null,

      designation_id:
        form.designation_id || null,

      branch_id:
        form.branch_id || null,

      date_of_birth:
        form.date_of_birth || null,

      gender:
        form.gender || null,

      phone_number:
        form.phone_number.trim() || null,

      address:
        form.address.trim() || null,

      emergency_contact_name:
        form.emergency_contact_name.trim() || null,

      emergency_contact_phone:
        form.emergency_contact_phone.trim() || null,

      joining_date:
        form.joining_date || null,

      employment_type:
        form.employment_type || null,

      reporting_manager_id:
        form.reporting_manager_id || null,
    };

    // Preserve unchanged organization references.
    // This allows editing profiles even when an
    // existing department or manager is inactive.
    if (isEdit) {
      for (const field of REFERENCE_FIELDS) {
        if (
          payload[field] ===
          (employee[field] || null)
        ) {
          delete payload[field];
        }
      }
    }

    // user_id is intentionally excluded.
    // Existing linked accounts remain unchanged.

    onSubmit(payload);
  }

  const departmentOptions = buildOptions(
    departments,
    "department_name",
    "Select department",
    form.department_id,
  );

  const designationOptions = buildOptions(
    designations,
    "designation_name",
    "Select designation",
    form.designation_id,
  );

  const branchOptions = buildOptions(
    branches,
    "branch_name",
    "Select branch",
    form.branch_id,
  );

  const reportingManagerOptions = buildOptions(
    employees
      .filter(
        (item) => getRecordId(item) !== currentId,
      )
      .map((item) => ({
        ...item,
        manager_label: item.full_name
          ? `${item.full_name} (${item.employee_code})`
          : item.employee_code,
      })),
    "manager_label",
    "Select reporting manager",
    form.reporting_manager_id,
  );

  const avatarInitials = (
    form.full_name.trim() ||
    form.employee_code.trim() ||
    "NE"
  )
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <Modal
      isOpen={isOpen}
      title={
        isEdit ? "Edit employee" : "Add employee"
      }
      size="lg"
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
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
            {isEdit ? (
              <Save size={16} />
            ) : (
              <UserPlus size={16} />
            )}

            {isSubmitting
              ? "Saving..."
              : isEdit
                ? "Save changes"
                : "Create employee"}
          </button>
        </>
      }
    >
      <div className="em-profile-header">
        <div className="em-profile-avatar">
          {avatarInitials}
        </div>

        <div className="em-profile-information">
          <h2>
            {form.full_name.trim() ||
              "New employee"}
          </h2>

          <p>
            {form.employee_code ||
              "Employee registration"}
          </p>

          <div className="em-form-caption">
            {isEdit
              ? "Update employee profile"
              : "Create a new employee profile"}
          </div>
        </div>
      </div>

      {isEdit && employee.user_id && (
        <div className="em-account-notice">
          <ShieldCheck size={22} />

          <div>
            <strong>Employee account linked</strong>

            <p>
              Updating this profile will not remove
              or change the employee login.
            </p>
          </div>
        </div>
      )}

      <form
        id="employee-form"
        className="form-grid em-employee-form"
        onSubmit={handleSubmit}
        aria-busy={isSubmitting}
      >
        {serverError && (
          <div className="form-field full-width">
            <ErrorMessage message={serverError} />
          </div>
        )}

        {/* EMPLOYEE INFORMATION */}

        <FormSection
          icon={UserRound}
          title="Employee information"
          description="Basic identity and personal details."
        />

        <FormField
          id="emp-name"
          label="Full name"
          value={form.full_name}
          onChange={(value) =>
            handleChange("full_name", value)
          }
          error={errors.full_name}
          placeholder="Enter employee full name"
          autoComplete="name"
          minLength={2}
          maxLength={100}
          required
          fullWidth
          disabled={isSubmitting}
        />

        <FormField
          id="emp-code"
          label="Employee code"
          value={form.employee_code}
          onChange={(value) =>
            handleChange("employee_code", value)
          }
          error={errors.employee_code}
          placeholder="e.g. EMP001"
          minLength={2}
          maxLength={30}
          required
          disabled={isSubmitting}
        />

        <FormField
          id="emp-dob"
          label="Date of birth"
          type="date"
          value={form.date_of_birth}
          onChange={(value) =>
            handleChange("date_of_birth", value)
          }
          error={errors.date_of_birth}
          disabled={isSubmitting}
        />

        <FormField
          id="emp-gender"
          label="Gender"
          options={GENDER_OPTIONS}
          value={form.gender}
          onChange={(value) =>
            handleChange("gender", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-phone"
          label="Phone number"
          type="tel"
          value={form.phone_number}
          onChange={(value) =>
            handleChange("phone_number", value)
          }
          error={errors.phone_number}
          placeholder="+91 98765 43210"
          autoComplete="tel"
          maxLength={20}
          disabled={isSubmitting}
        />

        {/* EMPLOYMENT DETAILS */}

        <FormSection
          icon={BriefcaseBusiness}
          title="Employment details"
          description="Department, designation and workplace assignments."
        />

        <FormField
          id="emp-type"
          label="Employment type"
          options={EMPLOYMENT_TYPE_OPTIONS}
          value={form.employment_type}
          onChange={(value) =>
            handleChange("employment_type", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-joining"
          label="Joining date"
          type="date"
          value={form.joining_date}
          onChange={(value) =>
            handleChange("joining_date", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-dept"
          label="Department"
          options={departmentOptions}
          value={form.department_id}
          onChange={(value) =>
            handleChange("department_id", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-desig"
          label="Designation"
          options={designationOptions}
          value={form.designation_id}
          onChange={(value) =>
            handleChange("designation_id", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-branch"
          label="Branch"
          options={branchOptions}
          value={form.branch_id}
          onChange={(value) =>
            handleChange("branch_id", value)
          }
          disabled={isSubmitting}
        />

        <FormField
          id="emp-manager"
          label="Reporting manager"
          options={reportingManagerOptions}
          value={form.reporting_manager_id}
          onChange={(value) =>
            handleChange(
              "reporting_manager_id",
              value,
            )
          }
          error={errors.reporting_manager_id}
          disabled={isSubmitting}
        />

        {/* CONTACT DETAILS */}

        <FormSection
          icon={Phone}
          title="Contact details"
          description="Address and emergency contact information."
        />

        <FormField
          id="emp-address"
          label="Residential address"
          type="textarea"
          value={form.address}
          onChange={(value) =>
            handleChange("address", value)
          }
          error={errors.address}
          placeholder="Enter complete residential address"
          autoComplete="street-address"
          maxLength={500}
          rows={3}
          fullWidth
          disabled={isSubmitting}
        />

        <FormField
          id="emp-em-name"
          label="Emergency contact name"
          value={form.emergency_contact_name}
          onChange={(value) =>
            handleChange(
              "emergency_contact_name",
              value,
            )
          }
          error={errors.emergency_contact_name}
          placeholder="Enter contact name"
          maxLength={100}
          disabled={isSubmitting}
        />

        <FormField
          id="emp-em-phone"
          label="Emergency contact phone"
          type="tel"
          value={form.emergency_contact_phone}
          onChange={(value) =>
            handleChange(
              "emergency_contact_phone",
              value,
            )
          }
          error={errors.emergency_contact_phone}
          placeholder="+91 XXXXX XXXXX"
          maxLength={20}
          disabled={isSubmitting}
        />

        <div className="form-field full-width">
          <p className="em-help-text">
            Fields marked with an asterisk (*) are
            required.
          </p>
        </div>
      </form>
    </Modal>
  );
}

export default EmployeeForm;
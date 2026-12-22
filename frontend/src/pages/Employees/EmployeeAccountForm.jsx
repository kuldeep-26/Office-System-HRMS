import { useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";

import Modal from "../../components/common/Modal";
import ErrorMessage from "../../components/common/ErrorMessage";

import "./employees.css";

export default function EmployeeAccountForm({
  employee,
  onClose,
  onSubmit,
}) {
  const [fullName, setFullName] = useState(
    employee.full_name || "",
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();

    if (busy) return;

    setError("");

    if (fullName.trim().length < 2) {
      setError("Enter a valid employee name.");
      return;
    }

    if (password.length < 12) {
      setError(
        "Password must contain at least 12 characters.",
      );
      return;
    }

    setBusy(true);

    try {
      await onSubmit({
        full_name: fullName.trim(),
        email: email.trim(),
        initial_password: password,
      });
    } catch (error) {
      setError(
        error.message ||
          "Unable to create employee login.",
      );
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (!busy) onClose();
  }

  return (
    <Modal
      isOpen
      title="Create employee login"
      onClose={close}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </button>

          <button
            type="submit"
            form="employee-account-form"
            className="btn btn-primary"
            disabled={busy}
          >
            {busy
              ? "Creating account..."
              : "Create employee login"}
          </button>
        </>
      }
    >
      <div className="em-account-notice">
        <ShieldCheck size={23} />

        <div>
          <strong>
            {employee.full_name ||
              employee.employee_code}
          </strong>

          <p>
            Create a login for this employee to
            access the employee application.
          </p>
        </div>
      </div>

      <ErrorMessage message={error} />

      <form
        id="employee-account-form"
        className="form-grid em-employee-form"
        onSubmit={submit}
      >
        <div className="form-field full-width">
          <label htmlFor="account-full-name">
            Full name
          </label>

          <input
            id="account-full-name"
            required
            minLength={2}
            maxLength={100}
            value={fullName}
            onChange={(event) =>
              setFullName(event.target.value)
            }
          />
        </div>

        <div className="form-field full-width">
          <label htmlFor="account-email">
            Email address
          </label>

          <input
            id="account-email"
            type="email"
            required
            autoComplete="email"
            placeholder="employee@company.com"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
          />
        </div>

        <div className="form-field full-width">
          <label htmlFor="account-password">
            Initial password
          </label>

          <div className="em-password-field">
            <input
              id="account-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
            />

            <button
              type="button"
              aria-label={
                showPassword
                  ? "Hide password"
                  : "Show password"
              }
              onClick={() =>
                setShowPassword((value) => !value)
              }
            >
              {showPassword
                ? <EyeOff size={18} />
                : <Eye size={18} />}
            </button>
          </div>

          <small className="em-help-text">
            Minimum 12 characters. Use a strong,
            unique password.
          </small>
        </div>
      </form>
    </Modal>
  );
}
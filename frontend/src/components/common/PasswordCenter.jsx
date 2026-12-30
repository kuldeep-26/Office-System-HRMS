import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import { sendEmployeeResetEmail } from "../../services/employeeService";
import EmployeeRecoveryPicker from "./EmployeeRecoveryPicker";
import "./PasswordCenter.css";

const ID = /^[0-9a-f]{24}$/i;
function resetLink() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  return { token: params.get("password-reset") || "", scope: params.get("scope") === "platform" ? "platform" : "organization" };
}

export default function PasswordCenter({ user, organizationId = "", email = "", onPasswordChanged }) {
  const [link] = useState(resetLink);
  const [mode, setMode] = useState(link.token ? "reset" : "");
  const [scope, setScope] = useState(link.scope);
  const [org, setOrg] = useState(organizationId);
  const [address, setAddress] = useState(email);
  const [token, setToken] = useState(link.token);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [employee, setEmployee] = useState(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [finished, setFinished] = useState(false);
  const canAssist = user?.role_names?.some(role => ["org_admin", "hr_manager"].includes(role));

  useEffect(() => {
    if (link.token) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [link]);

  function open(value) {
    setMode(value); setError(""); setMessage(""); setFinished(false);
    setCurrent(""); setNext(""); setConfirm(""); setShow(false);
    setEmployee(null);
    if (value === "forgot") { setOrg(organizationId); setAddress(email); }
    if (!value) setToken("");
  }

  async function submit(event) {
    event.preventDefault();
    setError(""); setMessage("");
    if (["reset", "change"].includes(mode) && (next.length < 15 || next.length > 128 || next !== confirm)) {
      setError("Use 15–128 characters and enter the same new password twice."); return;
    }
    if (mode === "forgot" && scope === "organization" && !/^(?:[a-f0-9]{24}|ORG_[0-9]{3,19})$/i.test(org.trim())) {
      setError("Enter your organization code or ID."); return;
    }
    if (mode === "employee" && (!canAssist || !ID.test(employee?.id || ""))) {
      setError("Select an eligible employee from the results."); return;
    }
    setBusy(true);
    try {
      let path, body;
      if (mode === "forgot") {
        path = "/password/forgot";
        body = { scope, email: address.trim(), ...(scope === "organization" ? { organization_id: org.trim() } : {}) };
      } else if (mode === "reset") {
        path = "/password/reset"; body = { scope, token: token.trim(), new_password: next, confirm_password: confirm };
      } else if (mode === "change") {
        path = "/password/change"; body = { current_password: current, new_password: next, confirm_password: confirm };
      }
      const result = mode === "employee"
        ? await sendEmployeeResetEmail(employee.id)
        : await apiRequest(path, { method: "POST", body, skipAuth: ["forgot", "reset"].includes(mode) });
      setMessage(result.message);
      if (mode === "employee") setEmployee(null);
      setCurrent(""); setNext(""); setConfirm(""); setShow(false);
      if (["reset", "change"].includes(mode)) { setToken(""); setFinished(true); }
    } catch (err) { setError(err.message || "Unable to complete request."); }
    finally { setBusy(false); }
  }

  return <section className="password-center" aria-label="Password security">
    <div className="password-actions">
      {user ? <>
        <button type="button" disabled={busy || finished} onClick={() => open(mode === "change" ? "" : "change")}>Change password</button>
        {canAssist && <button type="button" disabled={busy || finished} onClick={() => open(mode === "employee" ? "" : "employee")}>Send employee reset email</button>}
      </> : <>
        <button type="button" disabled={busy || finished} onClick={() => open("forgot")}>Forgot password?</button>
        <button type="button" disabled={busy || finished} onClick={() => open("reset")}>I have a reset code</button>
      </>}
    </div>
    {mode && <div className="password-card">
      <h3>{{forgot:"Recover your account",reset:"Set a new password",change:"Change your password",employee:"Employee account recovery"}[mode]}</h3>
      {error && <p role="alert" className="password-error">{error}</p>}
      {message && <p role="status" className="password-success">{message}</p>}
      {finished ? <button type="button" className="password-primary" onClick={() => { open(""); onPasswordChanged?.(); }}>Return to sign in</button> :
      <form onSubmit={submit}>
        {["forgot", "reset"].includes(mode) && <label>Account type<select value={scope} onChange={e => setScope(e.target.value)} disabled={busy || (mode === "reset" && Boolean(link.token))}><option value="organization">Organization / employee</option><option value="platform">Platform administrator</option></select></label>}
        {mode === "forgot" && <>
          {scope === "organization" && <label>Organization ID<input required value={org} onChange={e => setOrg(e.target.value)} maxLength={24} /></label>}
          <label>Registered email<input required type="email" value={address} onChange={e => setAddress(e.target.value)} autoComplete="email" /></label>
          <p>We will send a reset link and code to the registered email, if eligible.</p>
        </>}
        {mode === "employee" && <>
          <EmployeeRecoveryPicker selected={employee} onSelect={setEmployee} disabled={busy} />
          <p>A reset email is sent to the employee’s registered login address. You cannot see or set their password.</p>
        </>}
        {mode === "reset" && <label>Reset code<input required value={token} onChange={e => setToken(e.target.value)} maxLength={68} autoComplete="one-time-code" spellCheck={false} /></label>}
        {mode === "change" && <label>Current password<input type={show ? "text" : "password"} required value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" maxLength={128} /></label>}
        {["reset", "change"].includes(mode) && <>
          <label>New password<input required type={show ? "text" : "password"} value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" minLength={15} maxLength={128} /></label>
          <label>Confirm new password<input required type={show ? "text" : "password"} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" minLength={15} maxLength={128} /></label>
          <label className="password-check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show passwords</label>
          <p>Use a unique passphrase of at least 15 characters. All existing sessions will be invalidated.</p>
        </>}
        <div className="password-actions"><button type="submit" className="password-primary" disabled={busy || (mode === "employee" && !employee)}>{busy ? "Please wait…" : ["forgot","employee"].includes(mode) ? "Send reset email" : "Update password"}</button><button type="button" disabled={busy} onClick={() => open("")}>Cancel</button>{mode === "forgot" && message && <button type="button" disabled={busy} onClick={() => open("reset")}>Enter reset code</button>}</div>
      </form>}
    </div>}
  </section>;
}

import { useEffect, useId, useState } from "react";
import { searchEmployeeRecoveryAccounts } from "../../services/employeeService";

const LIMIT = 20;

export default function EmployeeRecoveryPicker({ selected, onSelect, disabled = false }) {
  const inputId = useId();
  const [input, setInput] = useState("");
  const [request, setRequest] = useState({ search: "", skip: 0 });
  const [snapshot, setSnapshot] = useState(null);
  const loading = snapshot?.request !== request;
  const items = loading ? [] : snapshot?.items || [];
  const error = loading ? "" : snapshot?.error || "";

  useEffect(() => {
    const controller = new AbortController();
    searchEmployeeRecoveryAccounts({ ...request, limit: LIMIT, signal: controller.signal })
      .then(result => {
        if (!Array.isArray(result?.items)) throw new Error("Invalid employee search response.");
        if (!controller.signal.aborted) {
          setSnapshot({ request, items: result.items, hasMore: result.has_more === true, error: "" });
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setSnapshot({ request, items: [], hasMore: false, error: err.message || "Unable to search employees." });
        }
      });
    return () => controller.abort();
  }, [request]);

  function search(skip = 0, term = input.trim()) {
    onSelect(null);
    setRequest({ search: term, skip });
  }

  return <div className="recovery-picker">
    <label htmlFor={inputId}>Find an employee</label>
      <div className="recovery-search">
        <input
          id={inputId}
          value={input}
          onChange={e => { setInput(e.target.value); onSelect(null); }}
          placeholder="Name, employee code or email"
          maxLength={100}
          autoComplete="off"
          disabled={disabled}
          onKeyDown={e => {
            if (e.key === "Enter") { e.preventDefault(); if (!disabled && !loading) search(); }
          }}
        />
        <button type="button" disabled={disabled || loading} onClick={() => search()}>Search</button>
      </div>

    {loading && <p role="status">Loading eligible employee accounts…</p>}
    {error && <div role="alert" className="password-error">
      {error} <button type="button" disabled={disabled} onClick={() => search(request.skip, request.search)}>Retry</button>
    </div>}
    {!loading && !error && !items.length && <p role="status">No eligible active employee accounts found. Try another search.</p>}

    {!loading && items.length > 0 && <>
      <div className="recovery-results" role="group" aria-label="Eligible employee accounts">
        {items.map(employee => {
          const name = employee.full_name || employee.employee_code || "Employee";
          const active = selected?.id === employee.id;
          return <button
            type="button"
            key={employee.id}
            className={`recovery-result ${active ? "is-selected" : ""}`}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => { setInput(request.search); onSelect(employee); }}
          >
            <span className="recovery-avatar">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span>
            <span className="recovery-identity"><strong>{name}</strong><span>{employee.employee_code} · {employee.email}</span></span>
            <span className="recovery-indicator" aria-hidden="true">{active ? "✓" : "○"}</span>
          </button>;
        })}
      </div>
      <div className="recovery-pagination">
        <button type="button" disabled={disabled || request.skip === 0} onClick={() => search(Math.max(0, request.skip - LIMIT), request.search)}>Previous</button>
        <span>Page {Math.floor(request.skip / LIMIT) + 1}</span>
        <button type="button" disabled={disabled || !snapshot.hasMore} onClick={() => search(request.skip + LIMIT, request.search)}>Next</button>
      </div>
    </>}

    {selected && <div className="recovery-recipient">
      <span>Reset email recipient</span>
      <strong>{selected.full_name || selected.employee_code}</strong>
      <span>{selected.email}</span>
    </div>}
  </div>;
}

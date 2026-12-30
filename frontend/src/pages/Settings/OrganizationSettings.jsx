import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import "./organizationSettings.css";

const fields = [
  ["legal_name", "Legal company name", "text", 150],
  ["contact_email", "Contact email", "email", 254],
  ["phone", "Office phone", "tel", 30],
  ["address", "Street address", "text", 300],
  ["city", "City", "text", 100],
  ["state", "State / region", "text", 100],
  ["postal_code", "Postal code", "text", 20],
  ["country", "Country", "text", 100],
];

export default function OrganizationSettings({ onNavigate }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest("/organization-settings", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setForm(result.profile);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setError("");
    setNotice("");
    setLoading(true);
    setRevision((previous) => previous + 1);
  }

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const payload = Object.fromEntries(
        fields.map(([key]) => [key, String(form[key] ?? "").trim()])
      );
      payload.contact_email = payload.contact_email || null;

      const result = await apiRequest(
        "/organization-settings/profile",
        { method: "PUT", body: payload }
      );

      setForm(result.profile);
      setData((previous) => ({
        ...previous,
        profile: result.profile,
        onboarding: previous.onboarding.map((step) =>
          step.key === "profile"
            ? {
                ...step,
                complete: Boolean(
                  result.profile.contact_email &&
                    result.profile.city &&
                    result.profile.country
                ),
              }
            : step
        ),
      }));
      setNotice("Company profile saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const completed = data?.onboarding.filter((step) => step.complete).length ?? 0;
  const total = data?.onboarding.length ?? 0;
  const progress = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="org-settings">
      <header className="os-heading">
        <div>
          <h1>Organization settings</h1>
          <p>Manage your company profile and review onboarding.</p>
        </div>
        <button type="button" className="os-button" onClick={refresh}
          disabled={loading || saving}>
          Refresh
        </button>
      </header>

      {error && <p role="alert" className="os-error">{error}</p>}
      {notice && <p role="status" className="os-success">{notice}</p>}
      {loading && <p role="status">Loading organization settings...</p>}

      {!loading && data && form && (
        <>
          <section className="os-card">
            <div className="os-progress-header">
              <div>
                <h2>Setup progress</h2>
                <p>{completed} of {total} basic setup checks completed</p>
              </div>
              <strong>{progress}%</strong>
            </div>
            <progress value={completed} max={total || 1}
              aria-label="Organization setup progress" />
            <div className="os-checklist">
              {data.onboarding.map((step) => (
                <div className="os-check" key={step.key}>
                  <span className={step.complete ? "os-done" : "os-pending"}>
                    {step.complete ? "Done" : "Pending"}
                  </span>
                  <span>{step.label}</span>
                  {!step.complete && step.section && step.section !== "Settings" && (
                    <button type="button" className="os-button"
                      disabled={saving} onClick={() => onNavigate(step.section)}>
                      Open
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <div className="os-grid">
            <section className="os-card">
              <h2>Company profile</h2>
              <form className="os-form" onSubmit={saveProfile}>
                {fields.map(([key, label, type, maxLength]) => (
                  <label key={key}>
                    {label}
                    <input type={type} maxLength={maxLength}
                      required={key === "legal_name"}
                      minLength={key === "legal_name" ? 2 : undefined}
                      value={form[key] ?? ""}
                      onChange={(event) => setForm((previous) => ({
                        ...previous,
                        [key]: event.target.value,
                      }))} />
                  </label>
                ))}
                <div className="os-actions">
                  <button className="os-button os-primary" type="submit"
                    disabled={saving}>
                    {saving ? "Saving..." : "Save profile"}
                  </button>
                  <button className="os-button" type="button"
                    disabled={saving} onClick={() => setForm(data.profile)}>
                    Reset changes
                  </button>
                </div>
              </form>
            </section>

            <section className="os-card">
              <h2>Company configuration</h2>
              <dl className="os-details">
                {[
                  ["Organization", data.organization.name],
                  ["Organization ID", data.organization.organization_code || data.organization.id],
                  ["Slug", data.organization.slug],
                  ["Timezone", data.organization.timezone],
                  ["Currency", data.organization.currency],
                  ["Status", data.organization.status],
                ].map(([label, value]) => (
                  <div key={label}><dt>{label}</dt><dd>{value || "Not set"}</dd></div>
                ))}
              </dl>
              <h3>Working week</h3>
              <div className="os-week">
                {["monday", "tuesday", "wednesday", "thursday",
                  "friday", "saturday", "sunday"].map((day) => (
                  <span key={day} className={
                    data.organization.working_days.includes(day)
                      ? "os-workday" : ""
                  }>{day.slice(0, 3)}</span>
                ))}
              </div>
              <p className="os-help">
                Calendar and currency are managed by the platform super admin.
              </p>
              <div className="os-actions">
                <button type="button" className="os-button"
                  disabled={saving} onClick={() => onNavigate("Leave")}>
                  Leave and holiday settings
                </button>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

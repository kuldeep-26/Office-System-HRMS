import { useState } from "react";
import "./App.css";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

function App() {
  const [organizationId, setOrganizationId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(() =>
  Boolean(sessionStorage.getItem("access_token"))
);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          organization_id: organizationId.trim(),
          email: email.trim(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to sign in. Please check your credentials."
        );
      }

      sessionStorage.setItem("access_token", data.access_token);
      sessionStorage.setItem("auth_user", JSON.stringify(data.user));

      setError("");
      setIsAuthenticated(true);
    } catch (err) {
      setError(err.message || "Could not connect to the server.");
    } finally {
      setIsLoading(false);
    }
  }
    if (isAuthenticated) {
    const user = JSON.parse(sessionStorage.getItem("auth_user") || "{}");

    function handleLogout() {
      sessionStorage.removeItem("access_token");
      sessionStorage.removeItem("auth_user");
      setIsAuthenticated(false);
    }

    return (
      <main className="dashboard-page">
        <header className="dashboard-header">
          <div className="brand">
            <div className="brand-mark">H</div>
            <span>Office HRMS</span>
          </div>

          <button type="button" onClick={handleLogout}>
            Sign out
          </button>
        </header>

        <section className="dashboard-content">
          <p className="eyebrow">ADMIN PORTAL</p>
          <h1>Welcome{user.email ? `, ${user.email}` : ""}</h1>
          <p>Your HRMS dashboard will be built here.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="brand">
          <div className="brand-mark">H</div>
          <span>Office HRMS</span>
        </div>

        <div className="login-content">
          <p className="eyebrow">ADMIN PORTAL</p>
          <h1>Welcome back</h1>
          <p className="subtitle">
            Sign in to manage your organization.
          </p>

          <form className="login-form" onSubmit={handleSubmit}>
            <label htmlFor="organizationId">Organization ID</label>
            <input
              id="organizationId"
              type="text"
              value={organizationId}
              onChange={(event) => setOrganizationId(event.target.value)}
              placeholder="Enter your organization ID"
              autoComplete="off"
              required
            />

            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="admin@company.com"
              autoComplete="username"
              required
            />

            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" disabled={isLoading}>
              {isLoading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="login-note">
            Secure access for organization administrators
          </p>
        </div>
      </section>

      <aside className="welcome-panel">
        <div className="welcome-copy">
          <span className="welcome-tag">PEOPLE · OPERATIONS · GROWTH</span>
          <h2>Everything your team needs, in one place.</h2>
          <p>
            Manage employees, attendance, leave, documents, and payroll
            through one connected workspace.
          </p>
        </div>
        <div className="welcome-footer">Office System HRMS</div>
      </aside>
    </main>
  );
}

export default App;
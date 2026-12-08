import { useEffect, useState } from "react";
import "./App.css";
import Sidebar from "./Sidebar";
import DashboardHeader from "./DashboardHeader";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

function App() {
  const [organizationId, setOrganizationId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(() =>
    Boolean(sessionStorage.getItem("access_token")),
  );
  const [activeSection, setActiveSection] = useState("Overview");

  const [employeeCount, setEmployeeCount] = useState(null);
  const [employeeCountLoading, setEmployeeCountLoading] = useState(false);
  const [employeeCountError, setEmployeeCountError] = useState("");

  const [checkedInToday, setCheckedInToday] = useState(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");

  const [pendingLeaveCount, setPendingLeaveCount] = useState(null);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [leaveError, setLeaveError] = useState("");

  const [openTaskCount, setOpenTaskCount] = useState(null);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState("");

  const refreshDashboard = async () => {
    const token = sessionStorage.getItem("access_token");

    if (!token) {
      return;
    }

    try {
      const [
        employeeResponse,
        attendanceResponse,
        leaveResponse,
        taskResponse,
      ] = await Promise.all([
        fetch(`${API_BASE_URL}/employees/count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),

        fetch(`${API_BASE_URL}/attendance/today-count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),

        fetch(`${API_BASE_URL}/leave-requests/pending-count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),

        fetch(`${API_BASE_URL}/tasks/open-count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
      ]);

      const responses = [
        employeeResponse,
        attendanceResponse,
        leaveResponse,
        taskResponse,
      ];

      if (responses.some((response) => !response.ok)) {
        throw new Error("Unable to refresh dashboard data.");
      }

      const [employeeData, attendanceData, leaveData, taskData] =
        await Promise.all(responses.map((response) => response.json()));

      setEmployeeCount(employeeData.total);
      setCheckedInToday(attendanceData.total);
      setPendingLeaveCount(leaveData.total);
      setOpenTaskCount(taskData.total);
    } catch (error) {
      console.error("Dashboard refresh failed:", error);
    }
  };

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
          data.detail || "Unable to sign in. Please check your credentials.",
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

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    async function fetchEmployeeCount() {
      setEmployeeCountLoading(true);
      setEmployeeCountError("");

      try {
        const token = sessionStorage.getItem("access_token");

        const response = await fetch(`${API_BASE_URL}/employees/count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Unable to load employee count.");
        }

        setEmployeeCount(data.total);
      } catch (err) {
        setEmployeeCountError(
          err.message || "Could not connect to the server.",
        );
      } finally {
        setEmployeeCountLoading(false);
      }
    }

    fetchEmployeeCount();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    async function fetchAttendanceCount() {
      setAttendanceLoading(true);
      setAttendanceError("");

      try {
        const token = sessionStorage.getItem("access_token");

        const response = await fetch(`${API_BASE_URL}/attendance/today-count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Unable to load attendance count.");
        }

        setCheckedInToday(data.total);
      } catch (err) {
        setAttendanceError(err.message || "Could not connect to the server.");
      } finally {
        setAttendanceLoading(false);
      }
    }

    fetchAttendanceCount();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    async function fetchPendingLeaveCount() {
      setLeaveLoading(true);
      setLeaveError("");

      try {
        const token = sessionStorage.getItem("access_token");

        const response = await fetch(
          `${API_BASE_URL}/leave-requests/pending-count`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || "Unable to load pending leave requests.",
          );
        }

        setPendingLeaveCount(data.total);
      } catch (err) {
        setLeaveError(err.message || "Could not connect to the server.");
      } finally {
        setLeaveLoading(false);
      }
    }

    fetchPendingLeaveCount();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    async function fetchOpenTaskCount() {
      setTasksLoading(true);
      setTasksError("");

      try {
        const token = sessionStorage.getItem("access_token");

        const response = await fetch(`${API_BASE_URL}/tasks/open-count`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Unable to load open task count.");
        }

        setOpenTaskCount(data.total);
      } catch (err) {
        setTasksError(err.message || "Could not connect to the server.");
      } finally {
        setTasksLoading(false);
      }
    }

    fetchOpenTaskCount();
  }, [isAuthenticated]);

  if (isAuthenticated) {
    const user = JSON.parse(sessionStorage.getItem("auth_user") || "{}");

    const navigationItems = [
      "Overview",
      "Employees",
      "Attendance",
      "Leave",
      "Departments",
      "Designations",
      "Branches",
      "Documents",
      "Payroll",
      "Projects",
      "Tasks",
      "Notifications",
    ];

    function handleLogout() {
      sessionStorage.removeItem("access_token");
      sessionStorage.removeItem("auth_user");
      setIsAuthenticated(false);
    }

    return (
      <main className="dashboard-layout">
        <Sidebar
          activeSection={activeSection}
          onSectionChange={setActiveSection}
        />

        <section className="dashboard-main">
          <DashboardHeader
            activeSection={activeSection}
            userEmail={user.email}
            onLogout={handleLogout}
          />

          <div className="dashboard-content">
            {activeSection === "Overview" ? (
              <>
                <h1>Welcome to Office HRMS</h1>
                <p className="dashboard-description">
                  Your organization’s people and operations workspace.
                </p>

                <button type="button" onClick={refreshDashboard}>
                  Refresh
                </button>

                <div className="dashboard-cards">
                  <article className="dashboard-card">
                    <span>Employees</span>

                    <strong>
                      {employeeCountLoading
                        ? "Loading..."
                        : employeeCountError
                          ? "—"
                          : (employeeCount ?? "—")}
                    </strong>

                    <p>
                      {employeeCountError
                        ? employeeCountError
                        : "Total employee records in your organization."}
                    </p>
                  </article>

                  <article className="dashboard-card">
                    <span>Attendance</span>

                    <strong>
                      {attendanceLoading
                        ? "Loading..."
                        : attendanceError
                          ? "—"
                          : (checkedInToday ?? "—")}
                    </strong>

                    <p>
                      {attendanceError
                        ? attendanceError
                        : "Employees checked in today."}
                    </p>
                  </article>

                  <article className="dashboard-card">
                    <span>Leave requests</span>

                    <strong>
                      {leaveLoading
                        ? "Loading..."
                        : leaveError
                          ? "—"
                          : (pendingLeaveCount ?? "—")}
                    </strong>

                    <p>{leaveError ? leaveError : "Pending leave requests."}</p>
                  </article>

                  <article className="dashboard-card">
                    <span>Tasks</span>

                    <strong>
                      {tasksLoading
                        ? "Loading..."
                        : tasksError
                          ? "—"
                          : (openTaskCount ?? "—")}
                    </strong>

                    <p>
                      {tasksError
                        ? tasksError
                        : "Open tasks in your organization."}
                    </p>
                  </article>
                </div>
              </>
            ) : (
              <div className="dashboard-placeholder">
                <h1>{activeSection}</h1>
                <p>
                  The {activeSection.toLowerCase()} page is not built yet. We’ll
                  add it in a later step.
                </p>
              </div>
            )}
          </div>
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
          <p className="subtitle">Sign in to manage your organization.</p>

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

            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}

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
            Manage employees, attendance, leave, documents, and payroll through
            one connected workspace.
          </p>
        </div>
        <div className="welcome-footer">Office System HRMS</div>
      </aside>
    </main>
  );
}

export default App;

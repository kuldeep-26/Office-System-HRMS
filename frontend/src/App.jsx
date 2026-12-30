import LeaveCalendar from "./pages/Leave/LeaveCalendar";
import { useCallback, useState, useEffect } from "react";
import "./App.css";
import "./components/common/common.css";
import "./App.css";
import "./theme.css";
import "./refinements.css";
import PasswordCenter from "./components/common/PasswordCenter";
import Sidebar from "./components/layout/Sidebar";
import Toast from "./components/common/Toast";
import Overview from "./pages/Overview/Overview";
import Employees from "./pages/Employees/Employees";
import Attendance from "./pages/Attendance/Attendance";
import Leave from "./pages/Leave/Leave";
import Departments from "./pages/Departments/Departments";
import Designations from "./pages/Designations/Designations";
import Branches from "./pages/Branches/Branches";
import Documents from "./pages/Documents/Documents";
import Payroll from "./pages/Payroll/Payroll";
import Projects from "./pages/Projects/Projects";
import Tasks from "./pages/Tasks/Tasks";
import Notifications from "./pages/Notifications/Notifications";
import { useAuth } from "./hooks/useAuth";
import { useDashboard } from "./hooks/useDashboard";
import DashboardHeader, {
  ThemeToggle,
} from "./components/layout/DashboardHeader";
import AttendanceReports from "./pages/AttendanceReports/AttendanceReports";
import Shifts from "./pages/Shifts/Shifts";
import OrganizationSettings from "./pages/Settings/OrganizationSettings";

function App() {
  const [organizationId, setOrganizationId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [activeSection, setActiveSection] = useState("Overview");
  const [toasts, setToasts] = useState([]);
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem("hrms-theme");

    if (saved === "light" || saved === "dark") {
      return saved;
    }

    return window.matchMedia(
      "(prefers-color-scheme: dark)"
    ).matches
      ? "dark"
      : "light";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    localStorage.setItem("hrms-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((current) =>
      current === "light" ? "dark" : "light"
    );
  };

  const {
    isAuthenticated,
    user,
    loginError,
    isLoggingIn,
    login,
    logout,
  } = useAuth();

  const {
    metrics,
    isRefreshing,
    refreshFeedback,
    clearRefreshFeedback,
    refreshDashboard,
    refreshMetric,
  } = useDashboard(isAuthenticated);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback((message, type = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    const ok = await login({ organizationId, email, password });
    if (ok) {
      setPassword("");
      setActiveSection("Overview");
      addToast("Signed in successfully.", "success");
    }
  }

  function handleLogout() {
    logout();
    setActiveSection("Overview");
  }

  function renderSection() {
    switch (activeSection) {
      case "Leave calendar": return <LeaveCalendar />;
      case "Attendance review":
        return <AttendanceReports />;
      case "Shifts":
        return <Shifts />;
      case "Settings":
        return (
          <OrganizationSettings
            onNavigate={setActiveSection}
          />
        );
      case "Overview":
        return (
          <Overview
            metrics={metrics}
            isRefreshing={isRefreshing}
            refreshFeedback={refreshFeedback}
            onRefresh={refreshDashboard}
            onDismissFeedback={clearRefreshFeedback}
            onNavigate={setActiveSection}
          />
        );
      case "Employees":
        return (
          <Employees
            user={user}
            onNotify={addToast}
            onEmployeeChanged={() => refreshMetric("employees")}
          />
        );
      case "Attendance":
        return (
          <Attendance
            onNotify={addToast}
            onAttendanceChanged={() => refreshMetric("attendance")}
          />
        );
      case "Leave":
        return (
          <Leave
            onNotify={addToast}
            onLeaveChanged={() => refreshMetric("leave")}
          />
        );
      case "Departments":
        return <Departments onNotify={addToast} />;
      case "Designations":
        return <Designations onNotify={addToast} />;
      case "Branches":
        return <Branches onNotify={addToast} />;
      case "Documents":
        return <Documents user={user} onNotify={addToast} />;
      case "Payroll":
        return <Payroll onNotify={addToast} />;
      case "Projects":
        return <Projects onNotify={addToast} />;
      case "Tasks":
        return (
          <Tasks
            onNotify={addToast}
            onTasksChanged={() => refreshMetric("tasks")}
          />
        );
      case "Notifications":
        return <Notifications onNotify={addToast} />;
      default:
        return (
          <Overview
            metrics={metrics}
            isRefreshing={isRefreshing}
            refreshFeedback={refreshFeedback}
            onRefresh={refreshDashboard}
            onDismissFeedback={clearRefreshFeedback}
            onNavigate={setActiveSection}
          />
        );
    }
  }

  if (isAuthenticated) {
    return (
      <main className="dashboard-layout">
        <Sidebar
          canManageShifts={user?.role_names?.includes("org_admin")}
          activeSection={activeSection}
          onSectionChange={setActiveSection}
        />

        <section className="dashboard-main">
          <DashboardHeader
            activeSection={activeSection}
            userEmail={user?.email}
            onLogout={handleLogout}
            theme={theme}
            onToggleTheme={toggleTheme}
          />

          <div className="dashboard-content">
            <PasswordCenter
              user={user}
              onPasswordChanged={handleLogout}
            />

            {renderSection()}
          </div>
        </section>

        <Toast toasts={toasts} onDismiss={dismissToast} />
      </main>
    );
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-toolbar">
          <div className="brand">
            <div className="brand-mark">H</div>
            <span>Office HRMS</span>
          </div>

          <ThemeToggle
            theme={theme}
            onToggle={toggleTheme}
          />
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
              placeholder="ORG_001 or existing organization ID"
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

            {loginError && (
              <p className="login-error" role="alert">
                {loginError}
              </p>
            )}

            <button type="submit" disabled={isLoggingIn}>
              {isLoggingIn ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <PasswordCenter
            organizationId={organizationId}
            email={email}
          />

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

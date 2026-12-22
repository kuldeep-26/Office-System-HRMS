import {
  Sun,
  Moon,
  LogOut,
  ChevronRight,
} from "lucide-react";

export function ThemeToggle({ theme, onToggle }) {
  const dark = theme === "dark";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={
        dark
          ? "Switch to light theme"
          : "Switch to dark theme"
      }
      title={dark ? "Light theme" : "Dark theme"}
    >
      {dark ? (
        <Sun size={19} strokeWidth={1.8} />
      ) : (
        <Moon size={19} strokeWidth={1.8} />
      )}
    </button>
  );
}

export default function DashboardHeader({
  activeSection,
  userEmail,
  onLogout,
  theme,
  onToggleTheme,
}) {
  return (
    <header className="dashboard-topbar">
      <div className="breadcrumb">
        <span>Workspace</span>

        <ChevronRight
          size={14}
          aria-hidden="true"
        />

        <strong>{activeSection}</strong>
      </div>

      <div className="dashboard-user">
        <ThemeToggle
          theme={theme}
          onToggle={onToggleTheme}
        />

        <div className="header-divider" />

        <div className="user-avatar">
          {(userEmail || "A")[0].toUpperCase()}
        </div>

        <div className="user-meta">
          <strong title={userEmail}>
            {userEmail || "Administrator"}
          </strong>

          <small>Organization Admin</small>
        </div>

        <button
          className="btn btn-secondary signout"
          type="button"
          onClick={onLogout}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={16} strokeWidth={1.8} />
          <span>Sign out</span>
        </button>
      </div>
    </header>
  );
}
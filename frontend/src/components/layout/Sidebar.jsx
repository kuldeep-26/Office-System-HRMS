import { useState } from "react";

import {
  LayoutDashboard,
  Users,
  Clock3,
  ClipboardList,
  CalendarClock,
  CalendarDays,
  Network,
  BriefcaseBusiness,
  MapPin,
  Files,
  Wallet,
  FolderKanban,
  ListChecks,
  Bell,
  Building2,
  ChevronRight,
  Menu,
  X,
  Settings,
} from "lucide-react";

const groups = [
  {
    label: "Workspace",
    items: [
      { name: "Overview", icon: LayoutDashboard },
      { name: "Employees", icon: Users },
      { name: "Attendance", icon: Clock3 },
      { name: "Attendance review", icon: ClipboardList },
      { name: "Leave calendar", icon: CalendarDays },
      { name: "Shifts", icon: CalendarClock },
      { name: "Leave", icon: CalendarDays },
    ],
  },
  {
    label: "Organization",
    items: [
      { name: "Departments", icon: Network },
      { name: "Designations", icon: BriefcaseBusiness },
      { name: "Branches", icon: MapPin },
      { name: "Documents", icon: Files },
      { name: "Payroll", icon: Wallet },
      { name: "Settings", icon: Settings },
    ],
  },
  {
    label: "Operations",
    items: [
      { name: "Projects", icon: FolderKanban },
      { name: "Tasks", icon: ListChecks },
      { name: "Notifications", icon: Bell },
    ],
  },
];

export default function Sidebar({
  canManageShifts,
  activeSection,
  onSectionChange,
}) {
  const [open, setOpen] = useState(false);

  return (
    <aside className="dashboard-sidebar">
      <div className="sidebar-brand-row">
        <div className="brand">
          <div className="brand-mark">
            <Building2 size={21} strokeWidth={2} />
          </div>

          <div>
            Office HRMS
            <small>Admin workspace</small>
          </div>
        </div>

        <button
          type="button"
          className="mobile-nav-toggle btn btn-secondary"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="main-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <nav
        id="main-nav"
        className={`sidebar-navigation ${
          open ? "is-open" : ""
        }`}
        aria-label="Main navigation"
      >
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <p className="sidebar-label">
              {group.label}
            </p>

            {group.items.filter((item) => !["Shifts", "Attendance review", "Leave calendar"].includes(item.name) || canManageShifts).map(({ name, icon: Icon }) => {
              const active = activeSection === name;

              return (
                <button
                  key={name}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  className={`sidebar-link ${
                    active ? "active" : ""
                  }`}
                  onClick={() => {
                    onSectionChange(name);
                    setOpen(false);
                  }}
                >
                  <Icon
                    size={18}
                    strokeWidth={1.8}
                    className="nav-icon"
                    aria-hidden="true"
                  />

                  <span>{name}</span>

                  {active && (
                    <ChevronRight
                      size={15}
                      className="nav-chevron"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="workspace-dot" />
        <span>Organization Admin</span>
      </div>
    </aside>
  );
}
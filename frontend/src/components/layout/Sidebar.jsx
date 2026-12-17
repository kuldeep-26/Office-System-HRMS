const NAVIGATION_ITEMS = [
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

function Sidebar({ activeSection, onSectionChange }) {
  return (
    <aside className="dashboard-sidebar">
      <div className="brand">
        <div className="brand-mark">H</div>
        <span>Office HRMS</span>
      </div>

      <p className="sidebar-label">WORKSPACE</p>

      <nav className="sidebar-navigation" aria-label="Main navigation">
        {NAVIGATION_ITEMS.map((item) => (
          <button
            key={item}
            type="button"
            className={
              activeSection === item
                ? "sidebar-link active"
                : "sidebar-link"
            }
            onClick={() => onSectionChange(item)}
          >
            {item}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">Organization Admin</div>
    </aside>
  );
}

export default Sidebar;

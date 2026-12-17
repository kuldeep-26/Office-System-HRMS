function DashboardHeader({ activeSection, userEmail, onLogout }) {
  return (
    <header className="dashboard-topbar">
      <div>
        <p className="eyebrow">ORGANIZATION ADMIN PORTAL</p>
        <h2>{activeSection}</h2>
      </div>

      <div className="dashboard-user">
        <span>{userEmail || "Signed-in user"}</span>

        <button type="button" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </header>
  );
}

export default DashboardHeader;

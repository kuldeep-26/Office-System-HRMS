import OrganizationDirectory from "../../components/common/OrganizationDirectory";

export default function Departments({ onNotify }) {
  return <OrganizationDirectory kind="department" onNotify={onNotify} />;
}

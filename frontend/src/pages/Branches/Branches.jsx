import OrganizationDirectory from "../../components/common/OrganizationDirectory";

export default function Branches({ onNotify }) {
  return <OrganizationDirectory kind="branch" onNotify={onNotify} />;
}

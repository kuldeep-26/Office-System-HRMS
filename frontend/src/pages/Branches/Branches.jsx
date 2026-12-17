import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import {
  createBranch,
  getBranches,
  updateBranch,
  updateBranchStatus,
} from "../../services/branchService";
import {
  getRecordId,
  normalizeList,
  paginateItems,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

const EMPTY_FORM = {
  branch_name: "",
  address: "",
  city: "",
  state: "",
  country: "",
  postal_code: "",
};

function Branches({ onNotify }) {
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewing, setViewing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getBranches({ skip: 0, limit: 100 });
      setBranches(normalizeList(data));
    } catch (err) {
      setError(err.message || "Unable to load branches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branches.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return [
        item.branch_name,
        item.city,
        item.state,
        item.country,
        item.address,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [branches, search, statusFilter]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      branch_name: item.branch_name || "",
      address: item.address || "",
      city: item.city || "",
      state: item.state || "",
      country: item.country || "",
      postal_code: item.postal_code || "",
    });
    setFormError("");
    setFormOpen(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    const name = form.branch_name.trim();
    if (name.length < 2 || name.length > 100) {
      setFormError("Branch name must be between 2 and 100 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        branch_name: name,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        country: form.country.trim() || null,
        postal_code: form.postal_code.trim() || null,
      };
      if (editing) {
        await updateBranch(getRecordId(editing), payload);
        onNotify?.("Branch updated.", "success");
      } else {
        await createBranch(payload);
        onNotify?.("Branch created.", "success");
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Unable to save branch.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusConfirm() {
    if (!statusTarget) return;
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === "active" ? "inactive" : "active";
    try {
      await updateBranchStatus(getRecordId(statusTarget), nextStatus);
      onNotify?.(`Branch marked ${nextStatus}.`, "success");
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      onNotify?.(err.message || "Unable to update branch status.", "error");
    } finally {
      setStatusUpdating(false);
    }
  }

  const columns = [
    { key: "branch_name", label: "Branch Name" },
    { key: "city", label: "City", render: (row) => row.city || "—" },
    { key: "state", label: "State", render: (row) => row.state || "—" },
    { key: "country", label: "Country", render: (row) => row.country || "—" },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="table-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setViewing(row)}
          >
            View
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => openEdit(row)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setStatusTarget(row)}
          >
            {row.status === "active" ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Branches</h1>
          <p className="page-subtitle">
            Manage office locations and organization branches.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadData}
            disabled={loading}
          >
            Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            + Add Branch
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={loadData} />

      <div className="panel-card">
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search branches by name, city, country..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter branches by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle="No branches found"
        />

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={setPage}
        />
      </div>

      <Modal
        isOpen={Boolean(viewing)}
        title="Branch Details"
        onClose={() => setViewing(null)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewing(null)}
          >
            Close
          </button>
        }
      >
        {viewing && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-label">Branch Name</span>
              <span className="detail-value">{viewing.branch_name}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Status</span>
              <span className="detail-value">
                <StatusBadge status={viewing.status} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">City</span>
              <span className="detail-value">{viewing.city || "—"}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">State</span>
              <span className="detail-value">{viewing.state || "—"}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Country</span>
              <span className="detail-value">{viewing.country || "—"}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Postal Code</span>
              <span className="detail-value">{viewing.postal_code || "—"}</span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Address</span>
              <span className="detail-value">{viewing.address || "—"}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={formOpen}
        title={editing ? "Edit Branch" : "Add Branch"}
        onClose={() => !submitting && setFormOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="branch-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="branch-form" className="form-grid" onSubmit={handleSave}>
          {formError && (
            <div className="form-field full-width">
              <ErrorMessage message={formError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="br-name">Branch Name *</label>
            <input
              id="br-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={form.branch_name}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, branch_name: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="br-city">City</label>
            <input
              id="br-city"
              type="text"
              maxLength={100}
              value={form.city}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, city: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="br-state">State</label>
            <input
              id="br-state"
              type="text"
              maxLength={100}
              value={form.state}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, state: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="br-country">Country</label>
            <input
              id="br-country"
              type="text"
              maxLength={100}
              value={form.country}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, country: e.target.value }))
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="br-postal">Postal Code</label>
            <input
              id="br-postal"
              type="text"
              maxLength={20}
              value={form.postal_code}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, postal_code: e.target.value }))
              }
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="br-address">Address</label>
            <textarea
              id="br-address"
              rows={2}
              maxLength={500}
              value={form.address}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, address: e.target.value }))
              }
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title="Update Branch Status"
        message={`Mark "${statusTarget?.branch_name || ""}" as ${statusTarget?.status === "active" ? "inactive" : "active"}?`}
        confirmLabel={
          statusTarget?.status === "active" ? "Deactivate" : "Activate"
        }
        confirmVariant={
          statusTarget?.status === "active" ? "danger" : "success"
        }
        isLoading={statusUpdating}
        onConfirm={handleStatusConfirm}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

export default Branches;

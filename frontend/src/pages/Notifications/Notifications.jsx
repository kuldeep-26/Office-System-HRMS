import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import {
  getNotifications,
  markNotificationAsRead,
} from "../../services/notificationService";
import {
  formatDateTime,
  getRecordId,
  normalizeList,
  paginateItems,
} from "../../utils/formatters";

const PAGE_SIZE = 10;

function Notifications({ onNotify }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getNotifications({
        skip: 0,
        limit: 100,
        unreadOnly,
      });
      setNotifications(normalizeList(data));
    } catch (err) {
      setError(err.message || "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read && !n.read_at).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((item) => {
      if (!q) return true;
      return [item.title, item.message, item.type, item.event_type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [notifications, search]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  async function handleMarkAsRead(item) {
    try {
      await markNotificationAsRead(getRecordId(item));
      onNotify?.("Notification marked as read.", "success");
      await loadData();
    } catch (err) {
      onNotify?.(
        err.message || "Unable to mark notification as read.",
        "error",
      );
    }
  }

  const columns = [
    {
      key: "title",
      label: "Title",
      render: (row) => row.title || row.event_type || "Notification",
    },
    { key: "message", label: "Message" },
    {
      key: "is_read",
      label: "Status",
      render: (row) => (
        <StatusBadge status={row.is_read || row.read_at ? "read" : "unread"} />
      ),
    },
    {
      key: "created_at",
      label: "Received",
      render: (row) => formatDateTime(row.created_at),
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
          {!row.is_read && !row.read_at && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleMarkAsRead(row)}
            >
              Mark Read
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p className="page-subtitle">
            View workspace alerts and unread notifications ({unreadCount} unread).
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
            placeholder="Search notifications..."
          />
          <div className="toolbar-filters">
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => {
                  setUnreadOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Unread only
            </label>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle="No notifications found"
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
        title="Notification Details"
        onClose={() => setViewing(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setViewing(null)}
            >
              Close
            </button>
            {viewing && !viewing.is_read && !viewing.read_at && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  handleMarkAsRead(viewing);
                  setViewing(null);
                }}
              >
                Mark as Read
              </button>
            )}
          </>
        }
      >
        {viewing && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-label">Title</span>
              <span className="detail-value">
                {viewing.title || viewing.event_type || "Notification"}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Received</span>
              <span className="detail-value">
                {formatDateTime(viewing.created_at)}
              </span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Message</span>
              <span className="detail-value">{viewing.message || "—"}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default Notifications;

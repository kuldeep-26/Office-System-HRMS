import { useCallback, useEffect, useMemo, useState } from "react";
import DataTable from "../../components/common/DataTable";
import SearchBar from "../../components/common/SearchBar";
import Pagination from "../../components/common/Pagination";
import ErrorMessage from "../../components/common/ErrorMessage";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import { getEmployees } from "../../services/employeeService";
import {
  deleteDocument,
  downloadDocument,
  getEmployeeDocuments,
  uploadEmployeeDocument,
} from "../../services/documentService";
import {
  formatDateTime,
  getRecordId,
  normalizeList,
  paginateItems,
} from "../../utils/formatters";

const PAGE_SIZE = 10;
const CATEGORIES = ["identity", "education", "employment", "tax", "other"];

function Documents({ user, onNotify }) {
  const [employees, setEmployees] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(
    user?.employee_id || "",
  );
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [viewing, setViewing] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadCategory, setUploadCategory] = useState("identity");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadEmployees() {
      try {
        const data = await getEmployees({ skip: 0, limit: 100 });
        if (!active) return;
        const list = normalizeList(data);
        setEmployees(list);
        setSelectedEmployeeId((prev) => {
          if (prev) return prev;
          return list[0] ? getRecordId(list[0]) : "";
        });
      } catch {
        // Employee list might be restricted for some roles; keep user.employee_id if present
      }
    }
    loadEmployees();
    return () => {
      active = false;
    };
  }, []);

  const loadDocuments = useCallback(async () => {
    if (!selectedEmployeeId) {
      setDocuments([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await getEmployeeDocuments(selectedEmployeeId, {
        skip: 0,
        limit: 100,
      });
      setDocuments(normalizeList(data));
    } catch (err) {
      setDocuments([]);
      setError(err.message || "Unable to load documents.");
    } finally {
      setLoading(false);
    }
  }, [selectedEmployeeId]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadDocuments();
    });
    return () => {
      cancelled = true;
    };
  }, [loadDocuments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return [
        doc.original_filename,
        doc.filename,
        doc.category,
        doc.description,
        doc.content_type,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [documents, search, categoryFilter]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  async function handleUpload(event) {
    event.preventDefault();
    setUploadError("");
    if (!selectedEmployeeId) {
      setUploadError("Please select an employee first.");
      return;
    }
    if (!uploadFile) {
      setUploadError("Please choose a file to upload.");
      return;
    }

    setUploading(true);
    try {
      await uploadEmployeeDocument(selectedEmployeeId, {
        file: uploadFile,
        category: uploadCategory,
        description: uploadDescription,
      });
      onNotify?.("Document uploaded successfully.", "success");
      setUploadOpen(false);
      setUploadFile(null);
      setUploadDescription("");
      await loadDocuments();
    } catch (err) {
      setUploadError(err.message || "Unable to upload document.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(doc) {
    try {
      await downloadDocument(
        getRecordId(doc),
        doc.original_filename || "document",
      );
    } catch (err) {
      onNotify?.(err.message || "Unable to download document.", "error");
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDocument(getRecordId(deleteTarget));
      onNotify?.("Document deleted.", "success");
      setDeleteTarget(null);
      await loadDocuments();
    } catch (err) {
      onNotify?.(err.message || "Unable to delete document.", "error");
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: "original_filename",
      label: "File Name",
      render: (row) => row.original_filename || row.filename || "Document",
    },
    { key: "category", label: "Category" },
    {
      key: "content_type",
      label: "Type",
      render: (row) => row.content_type || "—",
    },
    {
      key: "file_size",
      label: "Size",
      render: (row) =>
        typeof row.file_size === "number"
          ? `${(row.file_size / 1024).toFixed(1)} KB`
          : "—",
    },
    {
      key: "created_at",
      label: "Uploaded",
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
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleDownload(row)}
          >
            Download
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setDeleteTarget(row)}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="page-section">
      <div className="page-header">
        <div>
          <h1>Documents</h1>
          <p className="page-subtitle">
            Upload, inspect, download, and manage employee documents.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadDocuments}
            disabled={loading || !selectedEmployeeId}
          >
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedEmployeeId}
            onClick={() => {
              setUploadError("");
              setUploadOpen(true);
            }}
          >
            + Upload Document
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={loadDocuments} />

      <div className="panel-card">
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search documents..."
          />
          <div className="toolbar-filters">
            <select
              className="filter-select"
              value={selectedEmployeeId}
              onChange={(e) => {
                setSelectedEmployeeId(e.target.value);
                setPage(1);
              }}
              aria-label="Select employee"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => {
                const id = getRecordId(emp);
                return (
                  <option key={id} value={id}>
                    {emp.employee_code}
                  </option>
                );
              })}
            </select>

            <select
              className="filter-select"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={paginated}
          loading={loading}
          emptyTitle={
            selectedEmployeeId
              ? "No documents found"
              : "Select an employee to view documents"
          }
          emptyDescription={
            selectedEmployeeId
              ? "Upload a document for this employee."
              : "Choose an employee from the dropdown above."
          }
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
        title="Document Details"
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
            {viewing && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleDownload(viewing)}
              >
                Download
              </button>
            )}
          </>
        }
      >
        {viewing && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-label">Filename</span>
              <span className="detail-value">
                {viewing.original_filename || viewing.filename}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Category</span>
              <span className="detail-value">{viewing.category}</span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Content Type</span>
              <span className="detail-value">
                {viewing.content_type || "—"}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-label">Size</span>
              <span className="detail-value">
                {typeof viewing.file_size === "number"
                  ? `${(viewing.file_size / 1024).toFixed(1)} KB`
                  : "—"}
              </span>
            </div>
            <div className="detail-item full-width">
              <span className="detail-label">Description</span>
              <span className="detail-value">{viewing.description || "—"}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={uploadOpen}
        title="Upload Employee Document"
        size="sm"
        onClose={() => !uploading && setUploadOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={uploading}
              onClick={() => setUploadOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="document-upload-form"
              className="btn btn-primary"
              disabled={uploading}
            >
              {uploading ? "Uploading..." : "Upload"}
            </button>
          </>
        }
      >
        <form
          id="document-upload-form"
          className="form-grid"
          onSubmit={handleUpload}
        >
          {uploadError && (
            <div className="form-field full-width">
              <ErrorMessage message={uploadError} />
            </div>
          )}
          <div className="form-field full-width">
            <label htmlFor="doc-file">File *</label>
            <input
              id="doc-file"
              type="file"
              required
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            />
          </div>
          <div className="form-field full-width">
            <label htmlFor="doc-cat">Category *</label>
            <select
              id="doc-cat"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field full-width">
            <label htmlFor="doc-desc">Description</label>
            <textarea
              id="doc-desc"
              rows={2}
              value={uploadDescription}
              onChange={(e) => setUploadDescription(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Document"
        message={`Are you sure you want to delete "${deleteTarget?.original_filename || "this document"}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        isLoading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default Documents;

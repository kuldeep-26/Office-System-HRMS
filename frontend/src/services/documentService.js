import { apiDownload, apiRequest, buildQueryString } from "./api";

export function getEmployeeDocuments(employeeId, { skip = 0, limit = 100 } = {}) {
  return apiRequest(
    `/documents/${employeeId}${buildQueryString({ skip, limit })}`,
  );
}

export function uploadEmployeeDocument(
  employeeId,
  { file, category, description },
) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("category", category);
  if (description && description.trim()) {
    formData.append("description", description.trim());
  }

  return apiRequest(`/documents/${employeeId}/upload`, {
    method: "POST",
    body: formData,
  });
}

export function downloadDocument(documentId, filename) {
  return apiDownload(`/documents/${documentId}/download`, filename);
}

export function deleteDocument(documentId) {
  return apiRequest(`/documents/${documentId}`, {
    method: "DELETE",
  });
}

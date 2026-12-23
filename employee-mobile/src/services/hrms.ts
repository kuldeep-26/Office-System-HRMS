import { apiClient } from "./api";

// These paths and payloads mirror backend/app/api/routes and its Pydantic schemas.
export const hrms = {
  employee: (id: string) => apiClient.get(`/employees/${id}`).then((r) => r.data),
  attendance: () => apiClient.get("/attendance/my-history", { params: { limit: 50 } }).then((r) => r.data),
  checkIn: (key: string) => apiClient.post("/attendance/check-in", { idempotency_key: key }, { headers: { "X-Client-Source": "mobile" } }).then((r) => r.data),
  checkOut: (key: string) => apiClient.post("/attendance/check-out", { idempotency_key: key }, { headers: { "X-Client-Source": "mobile" } }).then((r) => r.data),
  corrections: () => apiClient.get("/attendance/corrections/my-requests").then((r) => r.data),
  createCorrection: (body: unknown) => apiClient.post("/attendance/corrections", body).then((r) => r.data),
  leaveRequests: () => apiClient.get("/leave-requests/my", { params: { limit: 100 } }).then((r) => r.data),
  leaveTypes: () => apiClient.get("/leave-types/", { params: { status: "active", limit: 100 } }).then((r) => r.data),
  leaveBalances: (year: number) => apiClient.get("/leave-balances/my", { params: { year } }).then((r) => r.data),
  createLeave: (body: unknown) => apiClient.post("/leave-requests/", body).then((r) => r.data),
  cancelLeave: (id: string) => apiClient.patch(`/leave-requests/${id}/cancel`).then((r) => r.data),
  holidays: (year: number) => apiClient.get("/holidays/", { params: { year, status: "active", limit: 100 } }).then((r) => r.data),
  tasks: () => apiClient.get("/tasks/", { params: { limit: 100 } }).then((r) => r.data),
  projects: () => apiClient.get("/projects/", { params: { limit: 100 } }).then((r) => r.data),
  notifications: () => apiClient.get("/notifications/", { params: { limit: 100 } }).then((r) => r.data),
  markNotificationRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data),
  documents: (employeeId: string) => apiClient.get(`/documents/${employeeId}`, { params: { limit: 100 } }).then((r) => r.data),
  downloadDocument: (id: string) => apiClient.get(`/documents/${id}/download`, { responseType: "arraybuffer" }),
  uploadDocument: (employeeId: string, file: { uri: string; name: string; type: string }, category: string, description = "") => {
    const body = new FormData();
    body.append("file", { uri: file.uri, name: file.name, type: file.type } as any);
    body.append("category", category);
    if (description) body.append("description", description);
    return apiClient.post(`/documents/${employeeId}/upload`, body).then((r) => r.data);
  },
  payslips: (skip = 0) => apiClient.get("/payroll/my-payslips", { params: { skip, limit: 20 } }).then((r) => r.data),
  payslip: (runId: string) => apiClient.get(`/payroll/${runId}/my-payslip`).then((r) => r.data),
};

export function rowsOf(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.balances)) return data.balances;
  if (Array.isArray(data?.documents)) return data.documents;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}
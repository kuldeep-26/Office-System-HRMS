import { apiRequest, buildQueryString } from "./api";

export function getDepartments({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/departments/${buildQueryString({ skip, limit })}`);
}

export function getDepartment(departmentId) {
  return apiRequest(`/departments/${departmentId}`);
}

export function createDepartment(payload) {
  return apiRequest("/departments/", {
    method: "POST",
    body: payload,
  });
}

export function updateDepartment(departmentId, payload) {
  return apiRequest(`/departments/${departmentId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateDepartmentStatus(departmentId, status) {
  return apiRequest(`/departments/${departmentId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

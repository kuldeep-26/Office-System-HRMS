import { apiRequest, buildQueryString } from "./api";

export function getEmployees({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/employees/${buildQueryString({ skip, limit })}`);
}

export function getEmployee(employeeId) {
  return apiRequest(`/employees/${employeeId}`);
}

export function createEmployee(payload) {
  return apiRequest("/employees/", {
    method: "POST",
    body: payload,
  });
}

export function updateEmployee(employeeId, payload) {
  return apiRequest(`/employees/${employeeId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateEmployeeStatus(employeeId, status) {
  return apiRequest(`/employees/${employeeId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

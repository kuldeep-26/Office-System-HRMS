import { apiRequest, buildQueryString } from "./api";

// Get all employees
export function getEmployees({
  skip = 0,
  limit = 100,
} = {}) {
  return apiRequest(
    `/employees/${buildQueryString({ skip, limit })}`,
  );
}

// Get individual employee
export function getEmployee(employeeId) {
  return apiRequest(`/employees/${employeeId}`);
}

// Create employee
export function createEmployee(payload) {
  return apiRequest("/employees/", {
    method: "POST",
    body: payload,
  });
}

// Update employee
export function updateEmployee(employeeId, payload) {
  return apiRequest(`/employees/${employeeId}`, {
    method: "PUT",
    body: payload,
  });
}

// Activate or deactivate employee
export function updateEmployeeStatus(employeeId, status) {
  return apiRequest(`/employees/${employeeId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

// Create employee application login
export function createEmployeeAccount(employeeId, payload) {
  return apiRequest(`/employee-accounts/${employeeId}`, {
    method: "POST",
    body: payload,
  });
}
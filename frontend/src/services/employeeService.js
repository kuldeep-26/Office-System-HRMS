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

// Create employee login account
export function createEmployeeAccount(employeeId, payload) {
  return apiRequest(`/employee-accounts/${employeeId}`, {
    method: "POST",
    body: payload,
  });
}

// Search eligible employee password recovery accounts
export function searchEmployeeRecoveryAccounts({
  search = "",
  skip = 0,
  limit = 20,
  signal,
} = {}) {
  return apiRequest(
    "/password/employees/recovery-accounts/search",
    {
      method: "POST",
      body: {
        search,
        skip,
        limit,
      },
      signal,
    },
  );
}

// Send employee password reset email
export function sendEmployeeResetEmail(employeeId) {
  if (!/^[0-9a-f]{24}$/i.test(String(employeeId || ""))) {
    throw new Error("Invalid employee record ID.");
  }

  return apiRequest(
    `/password/employees/${employeeId}/send-reset`,
    {
      method: "POST",
    },
  );
}
import { apiRequest, buildQueryString } from "./api";

export function getPayrollRuns({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/payroll/${buildQueryString({ skip, limit })}`);
}

export function getPayrollRun(payrollRunId) {
  return apiRequest(`/payroll/${payrollRunId}`);
}

export function createPayrollRun(payload) {
  return apiRequest("/payroll/", {
    method: "POST",
    body: payload,
  });
}

export function calculatePayrollRun(payrollRunId) {
  return apiRequest(`/payroll/${payrollRunId}/calculate`, {
    method: "POST",
  });
}

export function updatePayrollRunStatus(payrollRunId, { status, remarks }) {
  return apiRequest(`/payroll/${payrollRunId}/status`, {
    method: "PATCH",
    body: { status, remarks: remarks || null },
  });
}

export function getMyPayslip(payrollRunId) {
  return apiRequest(`/payroll/${payrollRunId}/my-payslip`);
}

export function getSalaryStructures({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/salary-structures/${buildQueryString({ skip, limit })}`);
}

export function createSalaryStructure(payload) {
  return apiRequest("/salary-structures/", {
    method: "POST",
    body: payload,
  });
}

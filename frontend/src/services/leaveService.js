import { apiRequest, buildQueryString } from "./api";

export function getOrganizationLeaveRequests({
  skip = 0,
  limit = 100,
  status,
  employee_id,
} = {}) {
  return apiRequest(
    `/leave-requests/${buildQueryString({ skip, limit, status, employee_id })}`,
  );
}

export function getMyLeaveRequests({ skip = 0, limit = 100, status } = {}) {
  return apiRequest(
    `/leave-requests/my${buildQueryString({ skip, limit, status })}`,
  );
}

export function createLeaveRequest(payload) {
  return apiRequest("/leave-requests/", {
    method: "POST",
    body: payload,
  });
}

export function updateLeaveRequest(requestId, payload) {
  return apiRequest(`/leave-requests/${requestId}`, {
    method: "PUT",
    body: payload,
  });
}

export function reviewLeaveRequest(requestId, { status, review_comment }) {
  return apiRequest(`/leave-requests/${requestId}/review`, {
    method: "PATCH",
    body: {
      status,
      review_comment: review_comment || null,
    },
  });
}

export function cancelLeaveRequest(requestId) {
  return apiRequest(`/leave-requests/${requestId}/cancel`, {
    method: "PATCH",
  });
}

export function getLeaveTypes({ skip = 0, limit = 100, status } = {}) {
  return apiRequest(
    `/leave-types/${buildQueryString({ skip, limit, status })}`,
  );
}

export function createLeaveType(payload) {
  return apiRequest("/leave-types/", {
    method: "POST",
    body: payload,
  });
}

export function updateLeaveType(leaveTypeId, payload) {
  return apiRequest(`/leave-types/${leaveTypeId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateLeaveTypeStatus(leaveTypeId, status) {
  return apiRequest(`/leave-types/${leaveTypeId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

export function getMyLeaveBalances() {
  return apiRequest("/leave-balances/my");
}

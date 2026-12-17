import { apiRequest, buildQueryString } from "./api";

export function getBranches({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/branches/${buildQueryString({ skip, limit })}`);
}

export function getBranch(branchId) {
  return apiRequest(`/branches/${branchId}`);
}

export function createBranch(payload) {
  return apiRequest("/branches/", {
    method: "POST",
    body: payload,
  });
}

export function updateBranch(branchId, payload) {
  return apiRequest(`/branches/${branchId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateBranchStatus(branchId, status) {
  return apiRequest(`/branches/${branchId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

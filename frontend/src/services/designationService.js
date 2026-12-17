import { apiRequest, buildQueryString } from "./api";

export function getDesignations({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/designations/${buildQueryString({ skip, limit })}`);
}

export function getDesignation(designationId) {
  return apiRequest(`/designations/${designationId}`);
}

export function createDesignation(payload) {
  return apiRequest("/designations/", {
    method: "POST",
    body: payload,
  });
}

export function updateDesignation(designationId, payload) {
  return apiRequest(`/designations/${designationId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateDesignationStatus(designationId, status) {
  return apiRequest(`/designations/${designationId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

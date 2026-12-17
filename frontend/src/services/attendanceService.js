import { apiRequest, buildQueryString } from "./api";

export function createIdempotencyKey(prefix = "att") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function checkIn(idempotencyKey = createIdempotencyKey("checkin")) {
  return apiRequest("/attendance/check-in", {
    method: "POST",
    body: { idempotency_key: idempotencyKey },
  });
}

export function checkOut(idempotencyKey = createIdempotencyKey("checkout")) {
  return apiRequest("/attendance/check-out", {
    method: "POST",
    body: { idempotency_key: idempotencyKey },
  });
}

export function getMyAttendanceHistory({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/attendance/my-history${buildQueryString({ skip, limit })}`);
}

export function getOrganizationAttendance({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/attendance/organization${buildQueryString({ skip, limit })}`);
}

export function getOrganizationCorrections({
  skip = 0,
  limit = 100,
  status,
} = {}) {
  return apiRequest(
    `/attendance/corrections${buildQueryString({ skip, limit, status })}`,
  );
}

export function getMyCorrections({ skip = 0, limit = 100, status } = {}) {
  return apiRequest(
    `/attendance/corrections/my-requests${buildQueryString({ skip, limit, status })}`,
  );
}

export function createAttendanceCorrection(payload) {
  return apiRequest("/attendance/corrections/", {
    method: "POST",
    body: payload,
  });
}

export function approveAttendanceCorrection(correctionId, reviewReason) {
  return apiRequest(`/attendance/corrections/${correctionId}/approve`, {
    method: "POST",
    body: { review_reason: reviewReason },
  });
}

export function rejectAttendanceCorrection(correctionId, reviewReason) {
  return apiRequest(`/attendance/corrections/${correctionId}/reject`, {
    method: "POST",
    body: { review_reason: reviewReason },
  });
}

export function applyAttendanceCorrection(correctionId) {
  return apiRequest(`/attendance/corrections/${correctionId}/apply`, {
    method: "POST",
  });
}

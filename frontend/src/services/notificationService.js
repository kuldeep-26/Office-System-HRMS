import { apiRequest, buildQueryString } from "./api";

export function getNotifications({
  skip = 0,
  limit = 100,
  unreadOnly = false,
} = {}) {
  return apiRequest(
    `/notifications/${buildQueryString({
      skip,
      limit,
      unread_only: unreadOnly,
    })}`,
  );
}

export function markNotificationAsRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
}

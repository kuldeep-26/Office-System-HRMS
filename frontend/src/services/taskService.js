import { apiRequest, buildQueryString } from "./api";

export function getTasks({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/tasks/${buildQueryString({ skip, limit })}`);
}

export function createTask(payload) {
  return apiRequest("/tasks/", {
    method: "POST",
    body: payload,
  });
}

export function updateTask(taskId, payload) {
  return apiRequest(`/tasks/${taskId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateTaskStatus(taskId, status) {
  return apiRequest(`/tasks/${taskId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

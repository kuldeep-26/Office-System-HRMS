import { apiRequest, buildQueryString } from "./api";

export function getProjects({ skip = 0, limit = 100 } = {}) {
  return apiRequest(`/projects/${buildQueryString({ skip, limit })}`);
}

export function createProject(payload) {
  return apiRequest("/projects/", {
    method: "POST",
    body: payload,
  });
}

export function updateProject(projectId, payload) {
  return apiRequest(`/projects/${projectId}`, {
    method: "PUT",
    body: payload,
  });
}

export function updateProjectStatus(projectId, status) {
  return apiRequest(`/projects/${projectId}/status`, {
    method: "PATCH",
    body: { status },
  });
}

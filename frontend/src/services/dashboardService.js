import { apiRequest } from "./api";

export async function getEmployeeCount() {
  return apiRequest("/employees/count");
}

export async function getAttendanceTodayCount() {
  return apiRequest("/attendance/today-count");
}

export async function getPendingLeaveCount() {
  return apiRequest("/leave-requests/pending-count");
}

export async function getOpenTaskCount() {
  return apiRequest("/tasks/open-count");
}

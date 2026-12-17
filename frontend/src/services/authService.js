import { apiRequest } from "./api";

export async function login({ organizationId, email, password }) {
  return apiRequest("/auth/login", {
    method: "POST",
    skipAuth: true,
    body: {
      organization_id: organizationId.trim(),
      email: email.trim(),
      password,
    },
  });
}

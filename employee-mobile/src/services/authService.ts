import { apiClient } from "./api";
import type { LoginRequest, LoginResponse } from "../types/auth";

export async function loginRequest(
  payload: LoginRequest,
): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>(
    "/auth/login",
    {
      organization_id: payload.organization_id.trim(),
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    },
    {
      headers: {
        "X-Skip-Auth": "true",
      },
    },
  );
  return response.data;
}

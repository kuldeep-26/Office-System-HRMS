import { AxiosError, InternalAxiosRequestConfig, create } from "axios";
import { getStoredToken } from "./storage";

const RAW_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL || "http://10.0.2.2:8000/api/v1";

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

interface ValidationDetailItem {
  msg?: string;
  loc?: (string | number)[];
}

export function extractErrorMessage(
  data: unknown,
  fallback = "Unable to complete request.",
): string {
  if (!data) return fallback;
  if (typeof data === "string") return data;

  const record = data as Record<string, unknown>;
  if (typeof record.detail === "string") return record.detail;

  if (Array.isArray(record.detail)) {
    const messages = (record.detail as ValidationDetailItem[])
      .map((item) => {
        if (typeof item === "string") return item;
        if (item?.msg) {
          const field = Array.isArray(item.loc)
            ? item.loc.slice(1).join(".")
            : "";
          return field ? `${field}: ${item.msg}` : item.msg;
        }
        return null;
      })
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length > 0) return messages.join("; ");
  }

  if (typeof record.message === "string") return record.message;
  return fallback;
}

export const apiClient = create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const skipAuth = (config.headers as Record<string, unknown>)?.[
      "X-Skip-Auth"
    ];
    if (skipAuth) {
      delete (config.headers as Record<string, unknown>)["X-Skip-Auth"];
      return config;
    }

    const token = await getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
);

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (!error.response) {
      return Promise.reject(
        new ApiError("Could not connect to the server.", 0),
      );
    }

    const { status, data, config } = error.response;
    const isLoginRequest = config?.url?.includes("/auth/login");

    if (status === 401 && !isLoginRequest && unauthorizedHandler) {
      unauthorizedHandler();
    }

    const fallbackByStatus: Record<number, string> = {
      401: "Your session has expired. Please sign in again.",
      403: "You do not have permission to perform this action.",
      404: "The requested resource was not found.",
      422: "Validation failed. Please check your input.",
      500: "An unexpected server error occurred.",
    };

    const message = extractErrorMessage(
      data,
      fallbackByStatus[status] || "Unable to complete request.",
    );
    return Promise.reject(new ApiError(message, status, data));
  },
);

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  "http://127.0.0.1:8000/api/v1"
).replace(/\/+$/, "");

const TOKEN_KEY = "hrms_platform_access_token";

// ==========================================
// PLATFORM TOKEN MANAGEMENT
// ==========================================

export const platformToken = () =>
  sessionStorage.getItem(TOKEN_KEY);

export const savePlatformToken = (token) =>
  sessionStorage.setItem(TOKEN_KEY, token);

export const clearPlatformToken = () =>
  sessionStorage.removeItem(TOKEN_KEY);

// ==========================================
// PLATFORM API REQUEST HANDLER
// ==========================================

async function request(
  path,
  {
    method = "GET",
    body,
    publicRequest = false,
    signal,
  } = {}
) {
  const token = platformToken();

  const headers = {
    Accept: "application/json",
  };

  if (token && !publicRequest) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      signal,
      cache: "no-store",
      body:
        body === undefined
          ? undefined
          : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === "AbortError") {
        throw error;
    }

    throw new Error(
        "Could not connect to the server.",
        { cause: error }
    );
    }

  const data = await response
    .json()
    .catch(() => null);

  // ========================================
  // ERROR HANDLING
  // ========================================

  if (!response.ok) {
    if (
      !publicRequest &&
      token &&
      platformToken() === token &&
      [401, 403].includes(response.status)
    ) {
      clearPlatformToken();

      window.dispatchEvent(
        new Event("hrms-platform-expired")
      );
    }

    let message = "Request failed. Please try again.";

    if (typeof data?.detail === "string") {
      message = data.detail;
    } else if (Array.isArray(data?.detail)) {
      message = data.detail
        .map((error) => error.msg || "Invalid input")
        .join("; ");
    }

    throw new Error(message);
  }

  return data;
}

// ==========================================
// PLATFORM ADMIN API SERVICES
// ==========================================

export const platformApi = {

  // Platform admin login
  login: (body) =>
    request("/platform-auth/login", {
      method: "POST",
      body,
      publicRequest: true,
    }),

  // Verify current platform session
  session: (signal) =>
    request("/organizations/session", {
      signal,
    }),

  // Platform dashboard statistics
  summary: (signal) =>
    request("/organizations/summary", {
      signal,
    }),

  // List organizations with pagination
  organizations: ({ search, state, page }, signal) => {
    const query = new URLSearchParams({
      page: String(page),
      page_size: "10",
    });

    if (search) {
      query.set("search", search);
    }

    if (state) {
      query.set("state", state);
    }

    return request(`/organizations?${query}`, {
      signal,
    });
  },

  // Create organization
  createOrganization: (body) =>
    request("/organizations", {
      method: "POST",
      body,
    }),

  // Update organization
  updateOrganization: (id, body) =>
    request(`/organizations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
    }),

  // Activate or suspend organization
  organizationStatus: (id, status) =>
    request(
      `/organizations/${encodeURIComponent(id)}/status`,
      {
        method: "PATCH",
        body: { status },
      }
    ),

  // Get organization administrators
  admins: (id, signal) =>
    request(
      `/organizations/${encodeURIComponent(id)}/admins`,
      {
        signal,
      }
    ),

  // Create organization administrator
  createAdmin: (id, body) =>
    request(
      `/organizations/${encodeURIComponent(id)}/admins`,
      {
        method: "POST",
        body,
      }
    ),

  // Activate or deactivate organization administrator
  adminStatus: (id, adminId, status) =>
    request(
      `/organizations/${encodeURIComponent(id)}/admins/${encodeURIComponent(adminId)}/status`,
      {
        method: "PATCH",
        body: { status },
      }
    ),
};
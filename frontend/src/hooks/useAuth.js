import { useCallback, useEffect, useState } from "react";
import { setUnauthorizedHandler } from "../services/api";
import { login as loginRequest } from "../services/authService";

function readStoredUser() {
  try {
    const raw = sessionStorage.getItem("auth_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function useAuth() {
  const [isAuthenticated, setIsAuthenticated] = useState(() =>
    Boolean(sessionStorage.getItem("access_token")),
  );
  const [user, setUser] = useState(() => readStoredUser());
  const [loginError, setLoginError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const logout = useCallback(() => {
    sessionStorage.removeItem("access_token");
    sessionStorage.removeItem("auth_user");
    setUser(null);
    setIsAuthenticated(false);
    setLoginError("");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const login = useCallback(async ({ organizationId, email, password }) => {
    setLoginError("");
    setIsLoggingIn(true);

    try {
      const data = await loginRequest({ organizationId, email, password });
      const roles = Array.isArray(data.user?.role_names)
        ? data.user.role_names
        : [];

      console.log("Received user roles:", roles);

      const allowedRoles = [
        "org_admin",
        "hr_manager",
        "manager"
      ];

      const hasAccess = roles.some(
        (role) => allowedRoles.includes(role)
      );

      if (!hasAccess) {
        throw new Error(
          "This account is not authorized to access the admin portal."
        );
      }
      sessionStorage.setItem("access_token", data.access_token);
      sessionStorage.setItem("auth_user", JSON.stringify(data.user));
      setUser(data.user);
      setIsAuthenticated(true);
      return true;
    } catch (err) {
      setLoginError(
        err.message || "Unable to sign in. Please check your credentials.",
      );
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  return {
    isAuthenticated,
    user,
    loginError,
    isLoggingIn,
    login,
    logout,
  };
}

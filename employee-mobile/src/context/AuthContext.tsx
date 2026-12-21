import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
} from "react";
import { setUnauthorizedHandler } from "../services/api";
import { loginRequest } from "../services/authService";
import {
  clearSession,
  getStoredToken,
  getStoredUser,
  saveSession,
} from "../services/storage";
import type { AuthUser, LoginRequest } from "../types/auth";
import { useQueryClient } from "@tanstack/react-query";

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isRestoring: boolean;
  isLoggingIn: boolean;
  loginError: string;
  login: (payload: LoginRequest) => Promise<boolean>;
  logout: () => Promise<void>;
  clearLoginError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState("");
  const queryClient = useQueryClient();
  const logoutInProgress = useRef(false);

  const logout = useCallback(async () => {
    if (logoutInProgress.current) return;

    logoutInProgress.current = true;

    try {
      await queryClient.cancelQueries();
      await clearSession();
    } finally {
      setIsAuthenticated(false);
      setUser(null);
      setLoginError("");

      queryClient.clear();
      logoutInProgress.current = false;
    }
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      try {
        const [token, storedUser] = await Promise.all([
          getStoredToken(),
          getStoredUser(),
        ]);
        if (mounted && token && storedUser) {
          setUser(storedUser);
          setIsAuthenticated(true);
        }
      } catch {
        if (mounted) {
          await clearSession();
          setUser(null);
          setIsAuthenticated(false);
        }
      } finally {
        if (mounted) {
          setIsRestoring(false);
        }
      }
    }

    void restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginRequest) => {
    setLoginError("");
    setIsLoggingIn(true);
    try {
      const data = await loginRequest(payload);
      if (
        !data.user.role_names?.includes("employee") ||
        !data.user.employee_id
      ) {
        throw new Error(
          "This account is not linked to an authorized employee."
        );
      }
      await saveSession(data.access_token, data.user);
      setUser(data.user);
      setIsAuthenticated(true);
      return true;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to sign in. Please check your credentials.";
      setLoginError(message);
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated,
      isRestoring,
      isLoggingIn,
      loginError,
      login,
      logout,
      clearLoginError: () => setLoginError(""),
    }),
    [user, isAuthenticated, isRestoring, isLoggingIn, loginError, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}

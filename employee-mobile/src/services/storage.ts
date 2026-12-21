import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { AuthUser } from "../types/auth";

const TOKEN_KEY = "hrms_access_token";
const USER_KEY = "hrms_auth_user";

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    window.sessionStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return window.sessionStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    window.sessionStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveSession(
  accessToken: string,
  user: AuthUser,
): Promise<void> {
  await Promise.all([
    setItem(TOKEN_KEY, accessToken),
    setItem(USER_KEY, JSON.stringify(user)),
  ]);
}

export async function getStoredToken(): Promise<string | null> {
  return getItem(TOKEN_KEY);
}

export async function getStoredUser(): Promise<AuthUser | null> {
  const raw = await getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await Promise.all([deleteItem(TOKEN_KEY), deleteItem(USER_KEY)]);
}

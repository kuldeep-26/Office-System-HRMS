import React, { createContext, useContext, useEffect, useState } from "react";
import { Platform, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";

type Mode = "system" | "light" | "dark";
const key = "hrms_appearance";
const Context = createContext<{ mode: Mode; dark: boolean; setMode: (mode: Mode) => void }>({ mode: "system", dark: false, setMode: () => {} });

export function ThemePreferenceProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setPreference] = useState<Mode>("system");
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const value = Platform.OS === "web" ? window.localStorage.getItem(key) : await SecureStore.getItemAsync(key);
        if (alive && (value === "system" || value === "light" || value === "dark")) setPreference(value);
      } catch { /* Theme can still be selected for this session. */ }
    })();
    return () => { alive = false; };
  }, []);
  function setMode(value: Mode) {
    setPreference(value);
    void (async () => {
      try {
        if (Platform.OS === "web") window.localStorage.setItem(key, value);
        else await SecureStore.setItemAsync(key, value);
      } catch { /* Keep the in-memory preference. */ }
    })();
  }
  return <Context.Provider value={{ mode, dark: mode === "dark" || (mode === "system" && system === "dark"), setMode }}>{children}</Context.Provider>;
}
export const useAppearance = () => useContext(Context);

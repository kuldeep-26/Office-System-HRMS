import React, { useMemo } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActivityIndicator, PaperProvider, useTheme } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { makeTheme } from "../theme/theme";
import { ThemePreferenceProvider, useAppearance } from "../theme/ThemePreference";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30000 } } });

function RootNavigator() {
  const { isAuthenticated, isRestoring } = useAuth();
  const { colors } = useTheme();
  if (isRestoring) return <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center" }}><ActivityIndicator /></View>;
  return <Stack screenOptions={{ headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.onSurface, headerTitleStyle: { fontWeight: "700" }, contentStyle: { backgroundColor: colors.background }, headerShadowVisible: false }}>
    <Stack.Protected guard={!isAuthenticated}><Stack.Screen name="login" options={{ headerShown: false }} /></Stack.Protected>
    <Stack.Protected guard={isAuthenticated}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="module/[name]" options={{ title: "Employee services" }} />
    </Stack.Protected>
  </Stack>;
}
function Providers() {
  const { dark } = useAppearance();
  const theme = useMemo(() => makeTheme(dark), [dark]);
  return <PaperProvider theme={theme}><QueryClientProvider client={queryClient}><AuthProvider><StatusBar style={dark ? "light" : "dark"} /><RootNavigator /></AuthProvider></QueryClientProvider></PaperProvider>;
}
export default function RootLayout() {
  return <SafeAreaProvider><ThemePreferenceProvider><Providers /></ThemePreferenceProvider></SafeAreaProvider>;
}

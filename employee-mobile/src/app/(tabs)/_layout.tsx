import React from "react";
import { Tabs, router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { IconButton, useTheme } from "react-native-paper";
import { useAppearance } from "../../theme/ThemePreference";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;
function Icon({ name, color, size }: { name: IconName; color: React.ComponentProps<typeof MaterialCommunityIcons>["color"]; size: number }) { return <MaterialCommunityIcons name={name} color={color} size={size} />; }
export default function TabLayout() {
  const { colors } = useTheme();
  const { dark, setMode } = useAppearance();
  return <Tabs screenOptions={{
    headerStyle: { backgroundColor: colors.surface },
    headerTintColor: colors.onSurface,
    headerTitleStyle: { fontWeight: "700", fontSize: 19 },
    headerShadowVisible: false,
    headerRight: () => <IconButton icon={dark ? "white-balance-sunny" : "weather-night"} accessibilityLabel={dark ? "Use light theme" : "Use dark theme"} onPress={() => setMode(dark ? "light" : "dark")} />,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.onSurfaceVariant,
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.outlineVariant },
    tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
  }}>
    <Tabs.Screen name="index" options={{ title: "Home", headerTitle: "Office HRMS", tabBarIcon: (props) => <Icon name="home-variant-outline" color={typeof props.color === "string" ? props.color : colors.onSurfaceVariant} size={props.size} />, headerLeft: () => <IconButton icon="bell-outline" accessibilityLabel="Notifications" onPress={() => router.push({ pathname: "/module/[name]", params: { name: "notifications" } })} /> }} />
    <Tabs.Screen name="attendance" options={{ title: "Attendance", tabBarIcon: (props) => <Icon name="clock-check-outline" color={typeof props.color === "string" ? props.color : colors.onSurfaceVariant} size={props.size} /> }} />
    <Tabs.Screen name="leave" options={{ title: "Leave", tabBarIcon: (props) => <Icon name="calendar-outline" color={typeof props.color === "string" ? props.color : colors.onSurfaceVariant} size={props.size} /> }} />
    <Tabs.Screen name="tasks" options={{ title: "Tasks", tabBarIcon: (props) => <Icon name="clipboard-check-outline" color={typeof props.color === "string" ? props.color : colors.onSurfaceVariant} size={props.size} /> }} />
    <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: (props) => <Icon name="account-circle-outline" color={typeof props.color === "string" ? props.color : colors.onSurfaceVariant} size={props.size} /> }} />
  </Tabs>;
}

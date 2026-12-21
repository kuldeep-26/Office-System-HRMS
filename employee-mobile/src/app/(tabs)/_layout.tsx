import React from "react";
import { Tabs } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ActivityIndicator } from "react-native-paper";
import { View } from "react-native";
import { useAuth } from "../../context/AuthContext";

function Icon({ name, color, size }: { name: keyof typeof MaterialCommunityIcons.glyphMap; color: any; size: number }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

export default function TabLayout() {
  const { isAuthenticated, isRestoring } = useAuth();
  if (isRestoring) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator /></View>;
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: "#fff" },
      headerTitleStyle: { fontWeight: "700", color: "#172033" },
      tabBarActiveTintColor: "#315bea",
      tabBarInactiveTintColor: "#687187",
      tabBarStyle: { backgroundColor: "#fff", borderTopColor: "#e8ebf2" },
    }}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: (p) => <Icon name="home-outline" {...p} /> }} />
      <Tabs.Screen name="attendance" options={{ title: "Attendance", tabBarIcon: (p) => <Icon name="clock-check-outline" {...p} /> }} />
      <Tabs.Screen name="leave" options={{ title: "Leave", tabBarIcon: (p) => <Icon name="calendar-account-outline" {...p} /> }} />
      <Tabs.Screen name="tasks" options={{ title: "Tasks", tabBarIcon: (p) => <Icon name="checkbox-marked-outline" {...p} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: (p) => <Icon name="account-circle-outline" {...p} /> }} />
    </Tabs>
  );
}

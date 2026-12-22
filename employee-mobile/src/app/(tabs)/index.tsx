import React, { useState } from "react";
import {
  View,
  ScrollView,
  StyleSheet,
  RefreshControl,
  Pressable,
} from "react-native";

import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Button, Text } from "react-native-paper";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "../../context/AuthContext";
import { hrms, rowsOf } from "../../services/hrms";
import {
  attendanceDaySummary,
  formatClock,
  formatMinutes,
  kolkataDate,
} from "../../utils/attendance";

type IconName =
  keyof typeof MaterialCommunityIcons.glyphMap;

const modules: {
  name: string;
  title: string;
  icon: IconName;
}[] = [
  {
    name: "holidays",
    title: "Calendar",
    icon: "calendar-month-outline",
  },
  {
    name: "payroll",
    title: "Payslips",
    icon: "wallet-outline",
  },
  {
    name: "documents",
    title: "Documents",
    icon: "file-document-outline",
  },
  {
    name: "projects",
    title: "Projects",
    icon: "folder-outline",
  },
  {
    name: "notifications",
    title: "Notifications",
    icon: "bell-outline",
  },
];

export default function Home() {
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const profile = useQuery({
    queryKey: ["employee", user?.employee_id],
    queryFn: () => hrms.employee(user!.employee_id!),
    enabled: !!user?.employee_id,
  });

  const attendance = useQuery({
    queryKey: ["attendance"],
    queryFn: hrms.attendance,
  });

  const tasks = useQuery({
    queryKey: ["tasks"],
    queryFn: hrms.tasks,
  });

  const leaves = useQuery({
    queryKey: ["leave-requests"],
    queryFn: hrms.leaveRequests,
  });

  const year = new Date().getFullYear();

  const balances = useQuery({
    queryKey: ["leave-balances", year],
    queryFn: () => hrms.leaveBalances(year),
  });

  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: hrms.notifications,
  });

  const employee = profile.data;

  const daily = attendanceDaySummary(
    rowsOf(attendance.data),
    kolkataDate()
  );

  const openTasks = rowsOf(tasks.data).filter(
    (item) => !["completed", "cancelled"].includes(item.status)
  );

  const pendingLeaves = rowsOf(leaves.data).filter(
    (item) => item.status === "pending"
  );

  const availableLeave = rowsOf(balances.data).reduce(
    (total, item) =>
      total + Number(item.available_balance || 0),
    0
  );

  const recentNotification = rowsOf(notifications.data)[0];

  const hasError =
    attendance.isError ||
    profile.isError ||
    tasks.isError ||
    leaves.isError ||
    balances.isError ||
    notifications.isError;

  async function refreshDashboard() {
    setRefreshing(true);

    try {
      await Promise.allSettled([
        profile.refetch(),
        attendance.refetch(),
        tasks.refetch(),
        leaves.refetch(),
        balances.refetch(),
        notifications.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refreshDashboard}
        />
      }
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.date}>
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </Text>

          <Text style={styles.greeting}>Welcome back</Text>

          <Text style={styles.muted}>
            {employee?.employee_code || user?.email}
          </Text>
        </View>

        <Pressable
          accessibilityLabel="Open profile"
          accessibilityRole="button"
          style={styles.avatar}
          onPress={() => router.push("/(tabs)/profile")}
        >
          <MaterialCommunityIcons
            name="account-outline"
            color="#4F46E5"
            size={26}
          />
        </Pressable>
      </View>

      <View style={styles.attendanceCard}>
        <Text style={styles.heroLabel}>
          Today&apos;s attendance
        </Text>

        <Text style={styles.heroTitle}>
          {attendance.isLoading
            ? "Loading..."
            : attendance.isError
              ? "Unavailable"
              : daily.isCheckedIn
                ? "You are checked in"
                : daily.events.length
                  ? "Session completed"
                  : "Not checked in"}
        </Text>

        <View style={styles.timeRow}>
          <View>
            <Text style={styles.heroLabel}>Check in</Text>
            <Text style={styles.time}>
              {formatClock(daily.checkIn)}
            </Text>
          </View>

          <View>
            <Text style={styles.heroLabel}>Check out</Text>
            <Text style={styles.time}>
              {formatClock(daily.checkOut)}
            </Text>
          </View>
        </View>

        <Text style={styles.heroLabel}>
          Working time:{" "}
          {attendance.isError || attendance.isLoading
            ? "—"
            : formatMinutes(daily.minutes)}
        </Text>

        <Button
          mode="contained"
          buttonColor="#FFFFFF"
          textColor="#4338CA"
          icon="clock-check-outline"
          style={{ marginTop: 18 }}
          onPress={() => router.push("/(tabs)/attendance")}
        >
          Manage attendance
        </Button>
      </View>

      <Text style={styles.sectionTitle}>Your overview</Text>

      <View style={styles.stats}>
        <Pressable
          style={styles.stat}
          onPress={() => router.push("/(tabs)/tasks")}
        >
          <Text style={styles.statNumber}>
            {tasks.isLoading || tasks.isError
              ? "—"
              : openTasks.length}
          </Text>

          <Text style={styles.muted}>Open tasks</Text>
        </Pressable>

        <Pressable
          style={styles.stat}
          onPress={() => router.push("/(tabs)/leave")}
        >
          <Text style={styles.statNumber}>
            {leaves.isLoading || leaves.isError
              ? "—"
              : pendingLeaves.length}
          </Text>

          <Text style={styles.muted}>Pending leaves</Text>
        </Pressable>
      </View>

      <Pressable
        style={styles.balanceCard}
        onPress={() => router.push("/(tabs)/leave")}
      >
        <MaterialCommunityIcons
          name="calendar-check-outline"
          size={26}
          color="#4F46E5"
        />

        <View style={{ flex: 1 }}>
          <Text style={styles.muted}>Available leave</Text>

          <Text style={styles.statNumber}>
            {balances.isLoading || balances.isError
              ? "—"
              : `${availableLeave} days`}
          </Text>
        </View>

        <MaterialCommunityIcons
          name="chevron-right"
          size={24}
          color="#94A3B8"
        />
      </Pressable>

      <Text style={styles.sectionTitle}>Quick access</Text>

      <View style={styles.modules}>
        {modules.map((module) => (
          <Pressable
            key={module.name}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.module,
              pressed && { opacity: 0.65 },
            ]}
            onPress={() =>
              router.push({
                pathname: "/module/[name]",
                params: { name: module.name },
              })
            }
          >
            <MaterialCommunityIcons
              name={module.icon}
              color="#4F46E5"
              size={26}
            />

            <Text style={styles.moduleTitle}>
              {module.title}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionTitle}>
        Recent activity
      </Text>

      <View style={styles.notification}>
        <Text style={{ fontWeight: "700" }}>
          {notifications.isError
            ? "Notifications unavailable"
            : notifications.isLoading
              ? "Loading..."
              : recentNotification?.title || "No notifications"}
        </Text>

        {recentNotification && !notifications.isError && (
          <Text style={styles.muted}>
            {recentNotification.message}
          </Text>
        )}

        <Button
          onPress={() =>
            router.push({
              pathname: "/module/[name]",
              params: { name: "notifications" },
            })
          }
        >
          View notifications
        </Button>
      </View>

      {hasError && (
        <Button onPress={refreshDashboard}>
          Retry unavailable information
        </Button>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#F5F7FB",
  },

  content: {
    padding: 18,
    gap: 16,
    paddingBottom: 30,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  date: {
    color: "#64748B",
    fontSize: 12,
  },

  greeting: {
    fontSize: 26,
    fontWeight: "800",
    color: "#101828",
    marginVertical: 5,
  },

  muted: {
    color: "#64748B",
    fontSize: 13,
  },

  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#E0E7FF",
    alignItems: "center",
    justifyContent: "center",
  },

  attendanceCard: {
    backgroundColor: "#4338CA",
    borderRadius: 24,
    padding: 22,
  },

  heroLabel: {
    color: "#E0E7FF",
    fontSize: 13,
  },

  heroTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    fontWeight: "800",
    marginTop: 8,
  },

  timeRow: {
    flexDirection: "row",
    gap: 35,
    marginVertical: 20,
  },

  time: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "700",
    marginTop: 5,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#101828",
  },

  stats: {
    flexDirection: "row",
    gap: 12,
  },

  stat: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },

  statNumber: {
    fontSize: 25,
    fontWeight: "800",
    color: "#4F46E5",
  },

  balanceCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },

  modules: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  module: {
    width: "30%",
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 16,
    gap: 10,
  },

  moduleTitle: {
    color: "#172033",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },

  notification: {
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 16,
    gap: 10,
  },
});
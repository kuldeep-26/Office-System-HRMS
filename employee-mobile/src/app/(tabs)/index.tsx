import React from "react";
import { Link } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Button, Text } from "react-native-paper";
import { useAuth } from "../../context/AuthContext";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, ErrorState, Loading, Notice, Panel, Screen, Section } from "../../components/ui";
import { attendanceDaySummary, formatClock, formatMinutes, kolkataDate } from "../../utils/attendance";

export default function Home() {
  const { user, logout } = useAuth();
  const profile = useQuery({ queryKey: ["employee", user?.employee_id], queryFn: () => hrms.employee(user!.employee_id!), enabled: !!user?.employee_id });
  const attendance = useQuery({ queryKey: ["attendance"], queryFn: hrms.attendance });
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: hrms.tasks });
  const leaves = useQuery({ queryKey: ["leave-requests"], queryFn: hrms.leaveRequests });
  const balances = useQuery({ queryKey: ["leave-balances", new Date().getFullYear()], queryFn: () => hrms.leaveBalances(new Date().getFullYear()) });
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: hrms.notifications });
  const employee = profile.data;
  const openTasks = rowsOf(tasks.data).filter((x) => !["completed", "cancelled"].includes(x.status));
  const pendingLeaves = rowsOf(leaves.data).filter((x) => x.status === "pending");
  const balanceRows = rowsOf(balances.data);
  const notificationRows = rowsOf(notifications.data);
  const events = rowsOf(attendance.data);
  const today = kolkataDate();
  const daily = attendanceDaySummary(events, today);
  const todays = daily.events;
  const checkedIn = daily.isCheckedIn;
  return <Screen>
    <Panel><Text variant="headlineSmall" style={{ fontWeight: "800", color: "#172033" }}>Hello{employee?.employee_code ? `, ${employee.employee_code}` : ""}</Text><Text style={{ color: "#687187", marginTop: 4 }}>Your workday, in one place.</Text>{profile.isLoading ? <Loading /> : profile.isError ? <Notice>Employee profile could not be loaded: {profile.error.message}</Notice> : <><DataLine label="Employee ID" value={employee?.employee_code} /><DataLine label="Department ID" value={employee?.department_id} /><DataLine label="Designation ID" value={employee?.designation_id} /></>}</Panel>
    <Section title="Today"><Panel><DataLine label="Attendance" value={checkedIn ? "Checked in" : todays.length ? "Completed" : "No attendance recorded"} /><DataLine label="Check-in" value={formatClock(daily.checkIn)} /><DataLine label="Check-out" value={formatClock(daily.checkOut)} /><DataLine label="Working time" value={formatMinutes(daily.minutes)} /><Link href="/(tabs)/attendance" asChild><Button mode="contained-tonal">Open attendance</Button></Link></Panel></Section>
    <Section title="Your overview"><Panel><DataLine label="Open tasks" value={tasks.isLoading ? "…" : tasks.isError ? "Unavailable" : openTasks.length} /><DataLine label="Pending leave requests" value={leaves.isLoading ? "…" : leaves.isError ? "Unavailable" : pendingLeaves.length} /><DataLine label="Available leave" value={balances.isLoading ? "…" : balances.isError ? "Unavailable" : balanceRows.length ? `${balanceRows.reduce((sum, item) => sum + Number(item.available_balance || 0), 0)} days` : "No balance"} /><Link href="/(tabs)/tasks" asChild><Button mode="text">View my tasks</Button></Link></Panel></Section>
    <Section title="Recent notifications"><Panel>{notifications.isError ? <Notice>{notifications.error.message}</Notice> : notificationRows.length ? <><Text variant="titleSmall" style={{ fontWeight: "700" }}>{notificationRows[0].title}</Text><Text style={{ color: "#687187", marginTop: 4 }}>{notificationRows[0].message}</Text><Link href={{ pathname: "/module/[name]", params: { name: "notifications" } }} asChild><Button mode="text">Open notification center</Button></Link></> : <Notice>{notifications.isLoading ? "Loading notifications…" : "No recent notifications."}</Notice>}</Panel></Section>
    <Section title="More self-service"><Panel><Notice>Available sections use your organization’s existing HRMS records.</Notice>{(["holidays", "payroll", "documents", "projects", "notifications"] as const).map((name) => <Link key={name} href={{ pathname: "/module/[name]", params: { name } }} asChild><Button mode="text" contentStyle={{ justifyContent: "flex-start" }}>{name[0].toUpperCase() + name.slice(1)}</Button></Link>)}</Panel></Section>
    {(tasks.isError || leaves.isError || attendance.isError) ? <ErrorState error={tasks.error || leaves.error || attendance.error} /> : null}
    <Button onPress={() => void logout()} textColor="#b42318">Sign out</Button>
  </Screen>;
}

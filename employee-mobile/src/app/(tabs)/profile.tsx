import React, { useState } from "react";
import { View } from "react-native";
import { Avatar, Button, SegmentedButtons, Text, useTheme } from "react-native-paper";
import { useQuery } from "@tanstack/react-query";
import PasswordPanel from "../../components/PasswordPanel";
import { useAuth } from "../../context/AuthContext";
import { hrms } from "../../services/hrms";
import { DataLine, ErrorState, Heading, Loading, Notice, Panel, Screen, Section, Status } from "../../components/ui";
import { useAppearance } from "../../theme/ThemePreference";

export default function Profile() {
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  const { mode, setMode } = useAppearance();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const profile = useQuery({ queryKey: ["employee", user?.employee_id], queryFn: () => hrms.employee(user!.employee_id!), enabled: !!user?.employee_id });
  const e = profile.data;
  const name = e?.full_name || user?.email || "Employee";
  return <Screen refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}>
    <Heading title="My profile" />
    <Panel><View style={{ alignItems: "center", gap: 10 }}><Avatar.Text size={72} label={name.slice(0,2).toUpperCase()} style={{ backgroundColor: colors.primaryContainer }} color={colors.onPrimaryContainer} /><Text variant="titleLarge" style={{ fontWeight: "800", textAlign: "center" }}>{name}</Text><Notice>{user?.email}</Notice>{e?.status ? <Status value={e.status} /> : null}</View></Panel>
    <Section title="Employee information">{profile.isLoading ? <Loading /> : profile.isError ? <ErrorState error={profile.error} retry={() => void profile.refetch()} /> : <Panel><DataLine label="Employee code" value={e?.employee_code} /><DataLine label="Phone" value={e?.phone_number} /><DataLine label="Joining date" value={e?.joining_date} /><DataLine label="Employment" value={e?.employment_type?.replaceAll("_"," ")} /><DataLine label="Department ID" value={e?.department_code || e?.department_id} /><DataLine label="Designation ID" value={e?.designation_code || e?.designation_id} /><DataLine label="Branch ID" value={e?.branch_code || e?.branch_id} /><Notice>Contact HR to update your employee details.</Notice></Panel>}</Section>
    <Section title="Appearance"><Panel><SegmentedButtons value={mode} onValueChange={v => { if (v === "system" || v === "light" || v === "dark") setMode(v); }} buttons={[{ value: "system", label: "System" },{ value: "light", label: "Light" },{ value: "dark", label: "Dark" }]} /></Panel></Section>
    <Section title="Password security"><Panel><PasswordPanel authenticated onPasswordChanged={logout} /></Panel></Section>
    <Section title="Account"><Panel>{confirm ? <><Notice>Sign out of this device?</Notice><Button mode="contained" buttonColor={colors.error} textColor={colors.onError} disabled={busy} loading={busy} onPress={async () => { setBusy(true); try { await logout(); } catch (err) { setError(err instanceof Error ? err.message : "Could not sign out."); } finally { setBusy(false); } }}>Confirm sign out</Button><Button disabled={busy} onPress={() => setConfirm(false)}>Stay signed in</Button></> : <Button icon="logout" mode="outlined" textColor={colors.error} onPress={() => setConfirm(true)}>Sign out</Button>}{error ? <Text style={{ color: colors.error }}>{error}</Text> : null}</Panel></Section>
  </Screen>;
}

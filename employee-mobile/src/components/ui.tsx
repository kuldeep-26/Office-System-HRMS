import React, { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Button, Card, Text, useTheme } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";

export function Screen({ children, refreshing = false, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  const { colors } = useTheme();
  return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled" refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}><View style={styles.inner}>{children}</View></ScrollView>;
}
export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={{ gap: 5 }}><Text variant="headlineSmall" style={{ fontWeight: "800" }}>{title}</Text>{subtitle ? <Notice>{subtitle}</Notice> : null}</View>;
}
export function Section({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <View style={styles.section}><View style={styles.sectionHeader}><Text variant="titleMedium" style={{ fontWeight: "800", flex: 1 }}>{title}</Text>{action}</View>{children}</View>;
}
export function Panel({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Card mode="outlined" style={{ borderRadius: 18, backgroundColor: colors.surface, borderColor: colors.outlineVariant }}><Card.Content style={{ gap: 10 }}>{children}</Card.Content></Card>;
}
export function Loading() { return <View style={styles.center}><ActivityIndicator /><Notice>Loading your information…</Notice></View>; }
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const { colors } = useTheme();
  return <Panel><Text style={{ color: colors.error }}>{error instanceof Error ? error.message : "Unable to load information."}</Text>{retry ? <Button mode="outlined" onPress={retry}>Try again</Button> : null}</Panel>;
}
export function Empty({ text = "Nothing to show yet." }: { text?: string }) {
  const { colors } = useTheme();
  return <View style={styles.center}><MaterialCommunityIcons name="inbox-outline" size={30} color={colors.onSurfaceVariant} /><Notice>{text}</Notice></View>;
}
export function DataLine({ label, value }: { label: string; value?: ReactNode }) {
  const { colors } = useTheme();
  return <View style={styles.line}><Text style={{ color: colors.onSurfaceVariant, flex: 1 }}>{label}</Text>{typeof value === "string" || typeof value === "number" ? <Text selectable style={styles.value}>{value === "" ? "—" : value}</Text> : <View style={{ flex: 1, alignItems: "flex-end" }}>{value ?? <Text>—</Text>}</View>}</View>;
}
export function Status({ value }: { value?: string }) {
  const theme = useTheme();
  const good = ["approved", "completed", "active", "read", "check_in"].includes(value || "");
  const bad = ["rejected", "cancelled", "inactive"].includes(value || "");
  const color = good ? (theme.dark ? "#86E1B1" : "#16794B") : bad ? theme.colors.error : (theme.dark ? "#FCD58B" : "#885A00");
  return <View style={{ alignSelf: "flex-start", backgroundColor: color + "18", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}><Text style={{ color, fontWeight: "700", fontSize: 12, textTransform: "capitalize" }}>{value?.replaceAll("_", " ") || "—"}</Text></View>;
}
export function Notice({ children }: { children: ReactNode }) { const { colors } = useTheme(); return <Text style={{ color: colors.onSurfaceVariant, lineHeight: 21 }}>{children}</Text>; }
const styles = StyleSheet.create({ screen: { padding: 16, paddingBottom: 30, flexGrow: 1, alignItems: "center" }, inner: { width: "100%", maxWidth: 760, gap: 18 }, section: { gap: 10 }, sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 }, line: { flexDirection: "row", gap: 12, alignItems: "center" }, value: { fontWeight: "600", flex: 1, textAlign: "right" }, center: { padding: 18, alignItems: "center", gap: 10 } });

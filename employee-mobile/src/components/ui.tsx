import React, { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Button, Card, HelperText, Text, useTheme } from "react-native-paper";

export function Screen({ children }: { children: React.ReactNode }) {
  return <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}
export function Section({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return <View style={styles.section}><View style={styles.sectionHeader}><Text variant="titleMedium" style={styles.title}>{title}</Text>{action}</View>{children}</View>;
}
export function Panel({ children }: { children: React.ReactNode }) {
  return <Card mode="elevated" style={styles.card}><Card.Content>{children}</Card.Content></Card>;
}
export function Loading() { return <View style={styles.center}><ActivityIndicator /><Text style={styles.muted}>Loading your information…</Text></View>; }
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Unable to load information.";
  return <Panel><HelperText type="error" visible>{msg}</HelperText>{retry ? <Button onPress={retry}>Try again</Button> : null}</Panel>;
}
export function Empty({ text = "Nothing to show yet." }: { text?: string }) { return <Text style={styles.muted}>{text}</Text>; }
export function DataLine({ label, value }: { label: string; value?: ReactNode }) { return <View style={styles.line}><Text style={styles.label}>{label}</Text>{typeof value === "string" || typeof value === "number" ? <Text style={styles.value}>{value || "—"}</Text> : <View style={{ flex: 1, alignItems: "flex-end" }}>{value || <Text style={styles.value}>—</Text>}</View>}</View>; }
export function Status({ value }: { value?: string }) {
  const color = value === "approved" || value === "completed" || value === "active" ? "#16794b" : value === "rejected" || value === "cancelled" ? "#b42318" : "#946200";
  return <Text style={{ color, fontWeight: "700", textTransform: "capitalize" }}>{value || "—"}</Text>;
}
export function Notice({ children }: { children: React.ReactNode }) { const t = useTheme(); return <Text style={{ color: t.colors.onSurfaceVariant, lineHeight: 20 }}>{children}</Text>; }
const styles = StyleSheet.create({ screen: { padding: 16, gap: 14, backgroundColor: "#f5f7fb", flexGrow: 1 }, section: { gap: 10 }, sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, title: { fontWeight: "700", color: "#172033" }, card: { borderRadius: 16, backgroundColor: "#fff" }, line: { flexDirection: "row", justifyContent: "space-between", gap: 14, paddingVertical: 7 }, label: { color: "#687187", flex: 1 }, value: { color: "#172033", fontWeight: "600", flex: 1, textAlign: "right" }, muted: { color: "#687187", marginTop: 8 }, center: { padding: 28, alignItems: "center" } });

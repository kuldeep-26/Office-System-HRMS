import React from "react";
import { Alert, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Text, TextInput } from "react-native-paper";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { useAuth } from "../../context/AuthContext";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Notice, Panel, Screen, Section, Status } from "../../components/ui";

export default function ModuleScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const module = String(name || "");
  const { user, isRestoring } = useAuth();
  const qc = useQueryClient();
  const [runId, setRunId] = React.useState("");
  const [selectedRun, setSelectedRun] = React.useState("");
  const [pickedFile, setPickedFile] = React.useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [category, setCategory] = React.useState("employment");
  const [holidayMonth, setHolidayMonth] = React.useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const payroll = useQuery({ queryKey: ["payslip", selectedRun], queryFn: () => hrms.payslip(selectedRun), enabled: !!user?.id && !!selectedRun });
  const queryFn: Record<string, (() => Promise<any>) | undefined> = {
    holidays: () => hrms.holidays(holidayMonth.getFullYear()),
    projects: hrms.projects,
    documents: user?.employee_id ? () => hrms.documents(user.employee_id!) : undefined,
    notifications: hrms.notifications,
  };
  const query = useQuery({ queryKey: [module, module === "holidays" ? holidayMonth.getFullYear() : "all"], queryFn: queryFn[module] || (() => Promise.resolve([])), enabled: !!user?.id && !!queryFn[module] });
  const approvedLeaves = useQuery({ queryKey: ["leave-requests"], queryFn: hrms.leaveRequests, enabled: !!user?.id && module === "holidays" });
  const read = useMutation({ mutationFn: hrms.markNotificationRead, onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }), onError: (e: Error) => Alert.alert("Could not update notification", e.message) });
  const upload = useMutation({ mutationFn: () => {
    if (!user?.employee_id || !pickedFile) throw new Error("Choose a document first.");
    if (typeof pickedFile.size === "number" && pickedFile.size > 5 * 1024 * 1024) throw new Error("Select a file no larger than 5 MB.");
    const extension = pickedFile.name.split(".").pop()?.toLowerCase();
    const mime = pickedFile.mimeType || "";
    const accepted: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    if (!extension || accepted[extension] !== mime) throw new Error("Backend accepts PDF, JPG, PNG, or DOCX files with a matching file type.");
    return hrms.uploadDocument(user.employee_id, { uri: pickedFile.uri, name: pickedFile.name, type: mime }, category);
  }, onSuccess: () => { setPickedFile(null); qc.invalidateQueries({ queryKey: ["documents"] }); Alert.alert("Upload complete", "Your document is saved to your employee record."); }, onError: (e: Error) => Alert.alert("Upload failed", e.message) });
  const download = useMutation({ mutationFn: async (item: any) => {
    const response = await hrms.downloadDocument(item.id);
    const safeName = String(item.original_filename || "document").split(/[\\/]/).pop() || "document";
    const file = new File(Paths.cache, `${Date.now()}-${safeName}`);
    await file.write(new Uint8Array(response.data));
    await file.preview({ title: safeName });
  }, onError: (e: Error) => Alert.alert("Could not open document", e.message) });
  const title = module ? `${module[0].toUpperCase()}${module.slice(1)}` : "More";
  if (isRestoring) return <Screen><Panel><Text>Restoring your session…</Text></Panel></Screen>;
  if (!user) return null;
  if (module === "payroll") return <Screen><Section title="My payslip"><Panel><Notice>The backend exposes an employee scoped payslip by payroll run ID, but has no endpoint listing available payroll runs. Enter a run ID supplied by your HR team to retrieve your own approved payslip.</Notice><TextInput label="Payroll run ID" value={runId} onChangeText={setRunId} mode="outlined" autoCapitalize="none" /><Button mode="contained" disabled={runId.trim().length !== 24} onPress={() => setSelectedRun(runId.trim())}>Load my payslip</Button>{payroll.isLoading ? <Text style={{ marginTop: 12 }}>Loading payslip…</Text> : payroll.isError ? <ErrorState error={payroll.error} retry={() => void payroll.refetch()} /> : payroll.data ? <><DataLine label="Period" value={`${payroll.data.period_start} – ${payroll.data.period_end}`} /><DataLine label="Net salary" value={payroll.data.net_salary ?? payroll.data.net_pay} /><Text variant="bodyMedium" style={{ marginTop: 10 }}>Payslip details</Text><Text selectable>{JSON.stringify(payroll.data, null, 2)}</Text></> : null}</Panel></Section></Screen>;
  if (module === "documents" && !user?.employee_id) return <Screen><Panel><Text>This login is not linked to an employee record.</Text></Panel></Screen>;
  if (!queryFn[module]) return <Screen><Panel><Text>This section is not available.</Text></Panel></Screen>;
  const data = rowsOf(query.data);
  const holidayRows = data;
  const leaveRows = rowsOf(approvedLeaves.data).filter((item) => item.status === "approved");
  const monthDays = new Date(holidayMonth.getFullYear(), holidayMonth.getMonth() + 1, 0).getDate();
  const monthOffset = new Date(holidayMonth.getFullYear(), holidayMonth.getMonth(), 1).getDay();
  const calendarCells = [...Array(monthOffset).fill(null), ...Array.from({ length: monthDays }, (_, i) => i + 1)];
  return <Screen>{module === "holidays" ? <Section title="Company calendar"><Panel><View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Button onPress={() => setHolidayMonth(new Date(holidayMonth.getFullYear(), holidayMonth.getMonth() - 1, 1))}>‹</Button><Text variant="titleMedium" style={{ fontWeight: "700" }}>{holidayMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text><Button onPress={() => setHolidayMonth(new Date(holidayMonth.getFullYear(), holidayMonth.getMonth() + 1, 1))}>›</Button></View><View style={{ flexDirection: "row", flexWrap: "wrap" }}>{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <Text key={`${d}${i}`} style={{ width: "14.28%", textAlign: "center", fontWeight: "700", color: "#687187", paddingVertical: 8 }}>{d}</Text>)}{calendarCells.map((day, i) => { if (!day) return <View key={`empty-${i}`} style={{ width: "14.28%", height: 42 }} />; const date = `${holidayMonth.getFullYear()}-${String(holidayMonth.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; const holiday = holidayRows.find((item) => String(item.holiday_date).slice(0, 10) === date); const onLeave = leaveRows.some((item) => item.start_date <= date && item.end_date >= date); const weekend = new Date(holidayMonth.getFullYear(), holidayMonth.getMonth(), day).getDay() % 6 === 0; return <View key={date} style={{ width: "14.28%", height: 42, alignItems: "center", justifyContent: "center", backgroundColor: holiday ? "#e8edff" : onLeave ? "#e5f5ec" : "transparent", borderRadius: 10 }}><Text style={{ color: weekend ? "#8790a3" : "#172033", fontWeight: holiday || onLeave ? "700" : "400" }}>{day}</Text></View>; })}</View><View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}><Text style={{ color: "#315bea" }}>■ Holiday</Text><Text style={{ color: "#16794b" }}>■ Approved leave</Text></View>{query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : null}{approvedLeaves.isError ? <Notice>Approved leave dates could not be loaded: {approvedLeaves.error.message}</Notice> : null}</Panel></Section> : null}<Section title={module === "holidays" ? `Holidays in ${holidayMonth.getFullYear()}` : title}>{query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <Panel><Text>Loading {module}…</Text></Panel> : data.length ? data.map((item, i) => <Panel key={item.id || i}>
      {module === "holidays" ? <><Text variant="titleMedium" style={{ fontWeight: "700" }}>{item.name || item.holiday_name || "Company holiday"}</Text><DataLine label="Date" value={item.date || item.holiday_date} /><DataLine label="Type" value={item.type || item.holiday_type} /></> : null}
      {module === "projects" ? <><Text variant="titleMedium" style={{ fontWeight: "700" }}>{item.name}</Text><DataLine label="Status" value={<Status value={item.status} />} /><DataLine label="Start date" value={item.start_date} /><DataLine label="Due date" value={item.due_date} />{item.description ? <Text style={{ marginTop: 8 }}>{item.description}</Text> : null}</> : null}
      {module === "documents" ? <><Text variant="titleMedium" style={{ fontWeight: "700" }}>{item.original_filename}</Text><DataLine label="Category" value={item.category} /><DataLine label="Description" value={item.description} /><DataLine label="Size" value={item.file_size ? `${Math.round(item.file_size / 1024)} KB` : undefined} /><Button mode="text" loading={download.isPending} onPress={() => download.mutate(item)}>Download / preview</Button></> : null}
      {module === "notifications" ? <><Text variant="titleMedium" style={{ fontWeight: "700" }}>{item.title || item.subject || "Notification"}</Text><Text style={{ marginVertical: 6 }}>{item.message || item.body || ""}</Text><DataLine label="Status" value={<Status value={item.status || (item.is_read ? "read" : "unread")} />} /><DataLine label="Received" value={item.created_at} />{!item.is_read && item.id ? <Button disabled={read.isPending} onPress={() => read.mutate(item.id)}>Mark as read</Button> : null}</> : null}
    </Panel>) : <Panel><Empty text={`No ${module} records available.`} /></Panel>}</Section>
    {module === "holidays" && approvedLeaves.isLoading ? <Notice>Checking your approved leave dates…</Notice> : null}
    {module === "documents" ? <Section title="Upload a document"><Panel><Notice>Allowed file types and limit are enforced by the backend: PDF, JPG, PNG, DOCX; maximum 5 MB. Uploads are saved to your own employee record.</Notice><View style={{ flexDirection: "row", flexWrap: "wrap" }}>{["identity", "education", "employment", "tax", "other"].map((value) => <Button key={value} mode={category === value ? "contained-tonal" : "text"} onPress={() => setCategory(value)}>{value}</Button>)}</View><Button mode="outlined" onPress={async () => { const result = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/jpeg", "image/png", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], copyToCacheDirectory: true }); if (!result.canceled) setPickedFile(result.assets[0]); }}>Choose file</Button>{pickedFile ? <Text style={{ marginVertical: 8 }}>{pickedFile.name}</Text> : null}<Button mode="contained" disabled={!pickedFile || upload.isPending} loading={upload.isPending} onPress={() => upload.mutate()}>Upload document</Button></Panel></Section> : null}
    {module === "notifications" ? <Panel><Notice>The backend supports listing and marking individual notifications as read. It has no mark-all or push-device registration endpoint.</Notice></Panel> : null}
  </Screen>;
}

import React from "react";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Text, TextInput } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { ErrorState, Panel, Screen, Section, Status } from "../../components/ui";
import { attendanceDaySummary, formatClock, formatMinutes, kolkataDate } from "../../utils/attendance";

export default function Attendance() {
  const qc = useQueryClient();
  const history = useQuery({ queryKey: ["attendance"], queryFn: hrms.attendance });
  const corrections = useQuery({ queryKey: ["attendance-corrections"], queryFn: hrms.corrections });
  const events = rowsOf(history.data);
  const today = kolkataDate();
  const daily = attendanceDaySummary(events, today);
  const todays = daily.events;
  const active = daily.isCheckedIn;
  const action = useMutation({ mutationFn: (kind: "in" | "out") => kind === "in" ? hrms.checkIn(`mobile-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`) : hrms.checkOut(`mobile-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["attendance"] }), onError: (e: Error) => Alert.alert("Attendance update failed", e.message) });
  const [date, setDate] = React.useState(today);
  const [time, setTime] = React.useState("09:00");
  const [reason, setReason] = React.useState("");
  const [correctionType, setCorrectionType] = React.useState("missing_check_in");
  const [eventId, setEventId] = React.useState("");
  const needsEvent = correctionType.startsWith("adjust_");
  const correction = useMutation({ mutationFn: (body: unknown) => hrms.createCorrection(body), onSuccess: () => { qc.invalidateQueries({ queryKey: ["attendance-corrections"] }); Alert.alert("Request sent", "Your correction request was submitted."); }, onError: (e: Error) => Alert.alert("Request failed", e.message) });
  return <Screen><Section title="Today"><Panel><Text variant="titleMedium" style={{ fontWeight: "700" }}>{active ? "You are checked in" : todays.length ? "Attendance session complete" : "No check-in recorded today"}</Text><Text style={{ color: "#687187", marginVertical: 8 }}>Attendance uses the secure self-service workflow provided by your HRMS.</Text><Text>Check-in: {formatClock(daily.checkIn)}</Text><Text>Check-out: {formatClock(daily.checkOut)}</Text><Text>Working time: {formatMinutes(daily.minutes)}</Text><Button mode="contained" disabled={action.isPending || active} loading={action.isPending && !active} onPress={() => action.mutate("in")}>Check in</Button><Button mode="outlined" style={{ marginTop: 8 }} disabled={action.isPending || !active} loading={action.isPending && active} onPress={() => action.mutate("out")}>Check out</Button><Text style={{ color: "#687187", marginTop: 8 }}>Face verification is not available in the backend attendance workflow.</Text></Panel></Section>
  {history.isError ? <ErrorState error={history.error} retry={() => void history.refetch()} /> : <Section title="Attendance history">{events.length ? events.map((e, i) => <Panel key={e.id || i}><Text style={{ fontWeight: "700" }}>{new Date(e.event_time).toLocaleString()}</Text><Text>{e.event_type === "check_in" ? "Check in" : "Check out"} · {e.source}</Text></Panel>) : <Panel><Text>No attendance history returned.</Text></Panel>}</Section>}
  <Section title="Request an attendance correction"><Panel><Text style={{ color: "#687187", marginBottom: 8 }}>Choose the correction requested. Adjustments must reference an event from your attendance history.</Text>{(["missing_check_in", "missing_check_out", "adjust_check_in", "adjust_check_out"] as const).map((kind) => <Button key={kind} mode={correctionType === kind ? "contained-tonal" : "text"} onPress={() => setCorrectionType(kind)}>{kind.replaceAll("_", " ")}</Button>)}<TextInput label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} mode="outlined" /><TextInput label="Proposed time (HH:mm)" value={time} onChangeText={setTime} mode="outlined" />{needsEvent ? <TextInput label="Original event ID" value={eventId} onChangeText={setEventId} mode="outlined" autoCapitalize="none" /> : null}<TextInput label="Reason (at least 10 characters)" value={reason} onChangeText={setReason} mode="outlined" multiline /><Button mode="contained-tonal" loading={correction.isPending} disabled={correction.isPending || reason.trim().length < 10 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || (needsEvent && !/^[0-9a-f]{24}$/i.test(eventId))} onPress={() => correction.mutate({ correction_type: correctionType, attendance_date: date, ...(needsEvent ? { original_event_id: eventId.trim() } : {}), proposed_event_time: `${date}T${time}:00+05:30`, reason: reason.trim() })}>Submit correction request</Button></Panel></Section>
  <Section title="Correction requests">{rowsOf(corrections.data).map((c, i) => <Panel key={c.id || i}><Text>{c.attendance_date} · {c.correction_type}</Text><Status value={c.status} /></Panel>)}{corrections.isError ? <ErrorState error={corrections.error} retry={() => void corrections.refetch()} /> : null}</Section>
  </Screen>;
}

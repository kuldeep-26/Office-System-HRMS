import React, { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip, Text, TextInput, useTheme } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Heading, Loading, Notice, Panel, Screen, Section, Status } from "../../components/ui";
import { attendanceDaySummary, formatClock, formatMinutes, kolkataDate } from "../../utils/attendance";

const kinds = ["missing_check_in", "missing_check_out", "adjust_check_in", "adjust_check_out"] as const;
export default function Attendance() {
  const qc = useQueryClient();
  const { colors } = useTheme();
  const history = useQuery({ queryKey: ["attendance"], queryFn: hrms.attendance });
  const corrections = useQuery({ queryKey: ["attendance-corrections"], queryFn: hrms.corrections });
  const events = rowsOf(history.data);
  const today = kolkataDate();
  const daily = attendanceDaySummary(events, today);
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("09:00");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<typeof kinds[number]>("missing_check_in");
  const [eventId, setEventId] = useState("");
  const [message, setMessage] = useState("");
  const needsEvent = kind.startsWith("adjust_");
  const matching = events.filter(e => e.event_type === (kind.endsWith("check_in") ? "check_in" : "check_out") && kolkataDate(new Date(e.event_time)) === date);
  const action = useMutation({
    mutationFn: (direction: "in" | "out") => {
      const key = `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      return direction === "in" ? hrms.checkIn(key) : hrms.checkOut(key);
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["attendance"] }); setMessage("Attendance recorded."); },
  });
  const correction = useMutation({ mutationFn: hrms.createCorrection, onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["attendance-corrections"] }); setReason(""); setShowForm(false); setMessage("Correction submitted for review."); } });
  const refresh = () => { void history.refetch(); void corrections.refetch(); };
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
  return <Screen refreshing={history.isRefetching || corrections.isRefetching} onRefresh={refresh}>
    <Heading title="Your workday" subtitle={today + " · India time"} />
    <Panel>
      <Status value={history.isError ? "unavailable" : history.isLoading ? "loading" : daily.isCheckedIn ? "check_in" : daily.events.length ? "completed" : "not checked in"} />
      <Text variant="displaySmall" style={{ color: colors.primary, fontWeight: "800" }}>{history.isError || history.isLoading ? "—" : formatMinutes(daily.minutes)}</Text>
      <Notice>Recorded working time</Notice>
      <DataLine label="Check in" value={formatClock(daily.checkIn)} /><DataLine label="Check out" value={formatClock(daily.checkOut)} />
      <Button mode="contained" icon={daily.isCheckedIn ? "logout" : "login"} loading={action.isPending} disabled={history.isFetching || history.isError || action.isPending} onPress={() => { setMessage(""); action.mutate(daily.isCheckedIn ? "out" : "in"); }}>{daily.isCheckedIn ? "Check out" : "Check in"}</Button>
      {action.isError ? <Text style={{ color: colors.error }}>{action.error.message}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </Panel>
    <Section title="Attendance history">{history.isLoading ? <Loading /> : history.isError ? <ErrorState error={history.error} retry={refresh} /> : events.length ? events.map((e, i) => <Panel key={e.id || i}><View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Status value={e.event_type} /><Text variant="titleMedium">{formatClock(e.event_time)}</Text></View><Notice>{kolkataDate(new Date(e.event_time))} · {e.source}</Notice></Panel>) : <Panel><Empty text="No attendance records yet." /></Panel>}</Section>
    <Section title="Corrections" action={<Button onPress={() => setShowForm(!showForm)}>{showForm ? "Close" : "New request"}</Button>}>
      {showForm ? <Panel><Notice>Select the correction you need.</Notice><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{kinds.map(k => <Chip key={k} selected={k === kind} onPress={() => { setKind(k); setEventId(""); }}>{k.replaceAll("_", " ")}</Chip>)}</View>
        <TextInput label="Date (YYYY-MM-DD)" mode="outlined" value={date} onChangeText={v => { setDate(v); setEventId(""); }} />
        <TextInput label="Proposed time (HH:mm)" mode="outlined" value={time} onChangeText={setTime} />
        {needsEvent ? <><Notice>Select the original event.</Notice>{matching.length ? matching.map(e => <Chip key={e.id} selected={eventId === e.id} onPress={() => setEventId(e.id)}>{formatClock(e.event_time)}</Chip>) : <Notice>No matching event found in loaded history.</Notice>}</> : null}
        <TextInput label="Reason (minimum 10 characters)" mode="outlined" value={reason} multiline maxLength={500} onChangeText={setReason} />
        <Button mode="contained" loading={correction.isPending} disabled={correction.isPending || !dateValid || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || reason.trim().length < 10 || (needsEvent && !matching.some(e => e.id === eventId))} onPress={() => correction.mutate({ correction_type: kind, attendance_date: date, proposed_event_time: `${date}T${time}:00+05:30`, reason: reason.trim(), ...(needsEvent ? { original_event_id: eventId } : {}) })}>Submit correction</Button>
        {correction.isError ? <Text style={{ color: colors.error }}>{correction.error.message}</Text> : null}</Panel> : null}
      {corrections.isLoading ? <Loading /> : corrections.isError ? <ErrorState error={corrections.error} retry={refresh} /> : rowsOf(corrections.data).length ? rowsOf(corrections.data).map((c,i) => <Panel key={c.id || i}><Text variant="titleMedium">{c.correction_type.replaceAll("_", " ")}</Text><Notice>{c.attendance_date} · {c.reason}</Notice><Status value={c.status} /></Panel>) : <Panel><Empty text="No correction requests." /></Panel>}
    </Section>
  </Screen>;
}

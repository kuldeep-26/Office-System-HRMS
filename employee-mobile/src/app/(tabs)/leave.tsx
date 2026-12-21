import React from "react";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Text, TextInput } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, ErrorState, Panel, Screen, Section, Status } from "../../components/ui";

export default function Leave() {
  const qc = useQueryClient();
  const [typeId, setTypeId] = React.useState("");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [reason, setReason] = React.useState("");
  const requests = useQuery({ queryKey: ["leave-requests"], queryFn: hrms.leaveRequests });
  const types = useQuery({ queryKey: ["leave-types"], queryFn: hrms.leaveTypes });
  const balances = useQuery({ queryKey: ["leave-balances", new Date().getFullYear()], queryFn: () => hrms.leaveBalances(new Date().getFullYear()) });
  const apply = useMutation({ mutationFn: hrms.createLeave, onSuccess: () => { qc.invalidateQueries({ queryKey: ["leave-requests"] }); qc.invalidateQueries({ queryKey: ["leave-balances"] }); Alert.alert("Leave submitted", "Your leave request was sent for review."); setReason(""); }, onError: (e: Error) => Alert.alert("Could not submit leave", e.message) });
  const cancel = useMutation({ mutationFn: hrms.cancelLeave, onSuccess: () => qc.invalidateQueries({ queryKey: ["leave-requests"] }), onError: (e: Error) => Alert.alert("Could not cancel request", e.message) });
  const validDates = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start;
  return <Screen>
    <Section title="Available leave balance">{balances.isError ? <ErrorState error={balances.error} retry={() => void balances.refetch()} /> : rowsOf(balances.data).length ? rowsOf(balances.data).map((b, i) => <Panel key={b.id || i}><DataLine label={b.leave_name || b.leave_type_name || `Leave type ${b.leave_type_id || ""}`} value={`${b.available_balance ?? "—"} days available`} /><DataLine label="Used" value={b.used} /><DataLine label="Pending" value={b.pending} /></Panel>) : <Panel><Text>{balances.isLoading ? "Loading balances…" : "No balance data available."}</Text></Panel>}</Section>
    <Section title="Apply for leave"><Panel><Text style={{ color: "#687187" }}>Choose one of your organization’s active leave types.</Text>{types.isError ? <><ErrorState error={types.error} retry={() => void types.refetch()} /><TextInput label="Leave type ID provided by HR" value={typeId} onChangeText={setTypeId} mode="outlined" autoCapitalize="none" /></> : rowsOf(types.data).map((t, i) => <Button key={t.id || i} mode={typeId === t.id ? "contained-tonal" : "text"} onPress={() => setTypeId(t.id)}>{t.leave_name} ({t.leave_code})</Button>)}<TextInput label="Start date (YYYY-MM-DD)" value={start} onChangeText={setStart} mode="outlined" /><TextInput label="End date (YYYY-MM-DD)" value={end} onChangeText={setEnd} mode="outlined" /><TextInput label="Reason" value={reason} onChangeText={setReason} mode="outlined" multiline maxLength={500} /><Button mode="contained" loading={apply.isPending} disabled={apply.isPending || !typeId || !validDates || reason.trim().length < 3} onPress={() => apply.mutate({ leave_type_id: typeId, start_date: start, end_date: end, reason: reason.trim() })}>Submit request</Button></Panel></Section>
    <Section title="Request history">{requests.isError ? <ErrorState error={requests.error} retry={() => void requests.refetch()} /> : rowsOf(requests.data).length ? rowsOf(requests.data).map((r, i) => <Panel key={r.id || i}><DataLine label="Dates" value={`${r.start_date} – ${r.end_date}`} /><DataLine label="Days" value={r.total_days} /><DataLine label="Status" value={<Status value={r.status} />} /><DataLine label="Reason" value={r.reason} />{r.status === "pending" ? <Button textColor="#b42318" disabled={cancel.isPending} onPress={() => cancel.mutate(r.id)}>Cancel request</Button> : null}</Panel>) : <Panel><Text>No leave requests yet.</Text></Panel>}</Section>
  </Screen>;
}

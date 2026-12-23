import React, { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip, Text, TextInput, useTheme } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Heading, Loading, Notice, Panel, Screen, Section, Status } from "../../components/ui";
import { kolkataDate } from "../../utils/attendance";

function validDate(v: string) { return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v; }
export default function Leave() {
  const qc = useQueryClient();
  const { colors } = useTheme();
  const [typeId, setTypeId] = useState("");
  const [start, setStart] = useState(kolkataDate());
  const [end, setEnd] = useState(kolkataDate());
  const [reason, setReason] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState("all");
  const [confirmId, setConfirmId] = useState("");
  const year = Number(kolkataDate().slice(0,4));
  const requests = useQuery({ queryKey: ["leave-requests"], queryFn: hrms.leaveRequests });
  const types = useQuery({ queryKey: ["leave-types"], queryFn: hrms.leaveTypes });
  const balances = useQuery({ queryKey: ["leave-balances", year], queryFn: () => hrms.leaveBalances(year) });
  const refresh = () => { void requests.refetch(); void types.refetch(); void balances.refetch(); };
  const invalidate = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["leave-requests"] }), qc.invalidateQueries({ queryKey: ["leave-balances"] })]); };
  const apply = useMutation({ mutationFn: hrms.createLeave, onSuccess: async () => { await invalidate(); setReason(""); setShowForm(false); } });
  const cancel = useMutation({ mutationFn: hrms.cancelLeave, onSuccess: async () => { await invalidate(); setConfirmId(""); } });
  const typeName = (id: string) => rowsOf(types.data).find(t => t.id === id)?.leave_name || "Leave";
  const items = rowsOf(requests.data).filter(r => filter === "all" || r.status === filter);
  return <Screen refreshing={requests.isRefetching || balances.isRefetching || types.isRefetching} onRefresh={refresh}>
    <Heading title="Time off" subtitle="Your balances and leave requests." />
    <Section title={`Leave balances · ${year}`} action={<Button mode="contained-tonal" icon="plus" onPress={() => setShowForm(!showForm)}>{showForm ? "Close" : "Apply"}</Button>}>
      {balances.isLoading ? <Loading /> : balances.isError ? <ErrorState error={balances.error} retry={refresh} /> : rowsOf(balances.data).length ? rowsOf(balances.data).map((b,i) => <Panel key={b.id || i}><Text variant="titleMedium">{typeName(b.leave_type_id)}</Text><Text variant="headlineMedium" style={{ color: colors.primary, fontWeight: "800" }}>{b.available_balance} days</Text><DataLine label="Used" value={b.used} /><DataLine label="Pending" value={b.pending} /></Panel>) : <Panel><Empty text="HR has not initialized your balances." /></Panel>}
    </Section>
    {showForm ? <Section title="New request"><Panel>
      {types.isLoading ? <Loading /> : types.isError ? <ErrorState error={types.error} retry={refresh} /> : <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{rowsOf(types.data).map(t => <Chip key={t.id} selected={typeId === t.id} onPress={() => setTypeId(t.id)}>{t.leave_name}</Chip>)}</View>}
      <TextInput label="Start date (YYYY-MM-DD)" mode="outlined" value={start} onChangeText={setStart} /><TextInput label="End date (YYYY-MM-DD)" mode="outlined" value={end} onChangeText={setEnd} /><TextInput label="Reason" multiline maxLength={500} mode="outlined" value={reason} onChangeText={setReason} />
      <Button mode="contained" loading={apply.isPending} disabled={apply.isPending || types.isError || !rowsOf(types.data).some(t => t.id === typeId) || !validDate(start) || !validDate(end) || end < start || reason.trim().length < 3} onPress={() => apply.mutate({ leave_type_id: typeId, start_date: start, end_date: end, reason: reason.trim() })}>Submit request</Button>
      {apply.isError ? <Text style={{ color: colors.error }}>{apply.error.message}</Text> : null}
    </Panel></Section> : null}
    {apply.isSuccess && !showForm ? <Notice>Leave request submitted for review.</Notice> : null}
    <Section title="Request history"><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{["all","pending","approved","rejected","cancelled"].map(f => <Chip key={f} selected={filter === f} onPress={() => setFilter(f)}>{f}</Chip>)}</View>
      {cancel.isError ? <Text style={{ color: colors.error }}>{cancel.error.message}</Text> : null}
      {requests.isLoading ? <Loading /> : requests.isError ? <ErrorState error={requests.error} retry={refresh} /> : items.length ? items.map(r => <Panel key={r.id}><Text variant="titleMedium" style={{ fontWeight: "700" }}>{typeName(r.leave_type_id)}</Text><Status value={r.status} /><DataLine label="From" value={r.start_date} /><DataLine label="To" value={r.end_date} /><DataLine label="Days" value={r.total_days} /><Notice>{r.reason}</Notice>{r.review_comment ? <DataLine label="Review" value={r.review_comment} /> : null}{r.status === "pending" ? confirmId === r.id ? <><Notice>Cancel this request?</Notice><Button textColor={colors.error} disabled={cancel.isPending} loading={cancel.isPending} onPress={() => cancel.mutate(r.id)}>Confirm cancellation</Button><Button onPress={() => setConfirmId("")}>Keep request</Button></> : <Button textColor={colors.error} onPress={() => setConfirmId(r.id)}>Cancel request</Button> : null}</Panel>) : <Panel><Empty text="No matching leave requests." /></Panel>}
    </Section>
  </Screen>;
}

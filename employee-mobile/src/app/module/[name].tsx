import React, { useState } from "react";
import { Platform, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip, Text, TextInput, useTheme } from "react-native-paper";
import { File, Paths } from "expo-file-system";
import { useAuth } from "../../context/AuthContext";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Heading, Loading, Notice, Panel, Screen, Section, Status } from "../../components/ui";
import { kolkataDate } from "../../utils/attendance";

function currency(value: unknown, code: string) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: code || "INR" }).format(Number(value)); }
  catch { return `${code} ${value}`; }
}
function Payslips() {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [manual, setManual] = useState("");
  const { colors } = useTheme();
  const list = useQuery({ queryKey: ["my-payslips", page], queryFn: () => hrms.payslips(page * 20) });
  const detail = useQuery({ queryKey: ["payslip", selected], queryFn: () => hrms.payslip(selected), enabled: !!selected });
  const p = detail.data;
  return <Screen refreshing={list.isRefetching || detail.isRefetching} onRefresh={() => { void list.refetch(); if (selected) void detail.refetch(); }}>
    <Heading title="My payslips" subtitle="Approved payroll statements" />
    {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={() => void list.refetch()} /> : rowsOf(list.data).length ? <Section title="Payroll periods">{rowsOf(list.data).map(r => <Panel key={r.payroll_run_id}><Text variant="titleMedium" style={{ fontWeight: "700" }}>{r.public_code} {r.period_start} – {r.period_end}</Text><Status value="approved" /><Button mode={selected === r.payroll_run_id ? "contained-tonal" : "outlined"} onPress={() => setSelected(r.payroll_run_id)}>View payslip</Button></Panel>)}<View style={{ flexDirection: "row", justifyContent: "space-between" }}><Button disabled={page === 0} onPress={() => setPage(v => v-1)}>Previous</Button><Button disabled={(page+1)*20 >= Number(list.data?.total || 0)} onPress={() => setPage(v => v+1)}>Next</Button></View></Section> : <Panel><Empty text="No approved payslips available." /></Panel>}
    {list.isError ? <Panel><Notice>If HR supplied a payroll run ID, you can still retrieve your own approved statement.</Notice><TextInput mode="outlined" label="Payroll run ID" value={manual} onChangeText={setManual} autoCapitalize="none" /><Button disabled={!/^(?:[0-9a-f]{24}|PAY_[0-9]{3,19})$/i.test(manual.trim())} onPress={() => setSelected(manual.trim())}>View payslip</Button></Panel> : null}
    {selected ? detail.isLoading ? <Loading /> : detail.isError ? <ErrorState error={detail.error} retry={() => void detail.refetch()} /> : p ? <Section title="Payslip details"><Panel><Notice>{p.period_start} – {p.period_end}</Notice><Text>Net pay</Text><Text variant="headlineLarge" style={{ fontWeight: "800", color: colors.primary }}>{currency(p.net_pay, p.currency)}</Text><DataLine label="Gross pay" value={currency(p.gross_pay, p.currency)} /><DataLine label="Unpaid leave days" value={p.unpaid_leave_days} /><DataLine label="Unpaid leave deduction" value={currency(p.unpaid_leave_deduction,p.currency)} /></Panel><Panel><Text variant="titleMedium">Earnings</Text>{(p.earnings || []).map((item: {name: string; amount: unknown}, i: number) => <DataLine key={i} label={item.name} value={currency(item.amount,p.currency)} />)}<Text variant="titleMedium">Deductions</Text>{(p.deductions || []).map((item: {name: string; amount: unknown}, i: number) => <DataLine key={i} label={item.name} value={currency(item.amount,p.currency)} />)}</Panel></Section> : null : null}
  </Screen>;
}

function Calendar() {
  const { colors } = useTheme();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const year = month.getFullYear();
  const query = useQuery({ queryKey: ["holidays", year], queryFn: () => hrms.holidays(year) });
  const leaves = useQuery({ queryKey: ["leave-requests"], queryFn: hrms.leaveRequests });
  const days = new Date(year, month.getMonth()+1, 0).getDate();
  const prefix = `${year}-${String(month.getMonth()+1).padStart(2,"0")}-`;
  const holidayRows = rowsOf(query.data);
  const leaveRows = rowsOf(leaves.data).filter(r=>r.status === "approved");
  return <Screen refreshing={query.isRefetching || leaves.isRefetching} onRefresh={() => { void query.refetch(); void leaves.refetch(); }}>
    <Heading title="Company calendar" />
    <Panel><View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Button onPress={() => setMonth(new Date(year, month.getMonth()-1,1))}>‹</Button><Text variant="titleMedium" style={{ fontWeight: "800" }}>{month.toLocaleDateString("en-IN",{month:"long",year:"numeric"})}</Text><Button onPress={() => setMonth(new Date(year,month.getMonth()+1,1))}>›</Button></View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{["S","M","T","W","T","F","S"].map((d,i)=><Text key={i} style={{ width:"14.28%", textAlign:"center", paddingVertical:8, color:colors.onSurfaceVariant }}>{d}</Text>)}{Array.from({ length: month.getDay()+days },(_,i)=>{const day=i-month.getDay()+1; const date=prefix+String(day).padStart(2,"0"); const holiday=holidayRows.some(h=>h.holiday_date===date); const leave=leaveRows.some(r=>r.start_date<=date && r.end_date>=date); return <View key={i} style={{width:"14.28%",height:42,alignItems:"center",justifyContent:"center",borderRadius:8,backgroundColor:day>0 && holiday?colors.primaryContainer:day>0 && leave?colors.secondaryContainer:"transparent",borderWidth:day>0 && date===kolkataDate()?1:0,borderColor:colors.primary}}>{day>0?<Text style={{fontWeight:holiday||leave?"800":"400"}}>{day}</Text>:null}</View>;})}</View>
      <Notice>Indigo: holiday · Secondary highlight: approved leave · Outline: today</Notice>
    </Panel>
    {leaves.isError ? <ErrorState error={leaves.error} retry={() => void leaves.refetch()} /> : null}
    <Section title="Holidays this month">{query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : holidayRows.some(h=>h.holiday_date?.startsWith(prefix)) ? holidayRows.filter(h=>h.holiday_date?.startsWith(prefix)).map(h=><Panel key={h.id}><Text variant="titleMedium">{h.name}</Text><Notice>{h.holiday_date}</Notice>{h.description?<Notice>{h.description}</Notice>:null}</Panel>):<Panel><Empty text="No holidays listed for this month." /></Panel>}</Section>
  </Screen>;
}

function Records({ module }: { module: "documents" | "notifications" | "projects" }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const [unread, setUnread] = useState(false);
  const query = useQuery({ queryKey: module === "documents" ? ["documents", user?.employee_id] : [module], queryFn: () => module === "documents" ? hrms.documents(user!.employee_id!) : module === "notifications" ? hrms.notifications() : hrms.projects(), enabled: !!user?.employee_id });
  const read = useMutation({ mutationFn: hrms.markNotificationRead, onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const download = useMutation({ mutationFn: async (item: {id: string; original_filename: string; content_type: string}) => {
    const response = await hrms.downloadDocument(item.id);
    const name = String(item.original_filename || "document").split(/[\\/]/).pop() || "document";
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(new Blob([response.data], { type: item.content_type || "application/octet-stream" }));
      const a = document.createElement("a"); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    } else {
      const file = new File(Paths.cache,`${Date.now()}-${name}`);
      try { await file.write(new Uint8Array(response.data)); await file.preview({ title: name }); }
      catch (error) { try { file.delete(); } catch { /* cleanup failed preview */ } throw error; }
    }
  } });
  const rows = rowsOf(query.data);
  const items = module === "notifications" && unread ? rows.filter(r=>!r.is_read) : rows;
  return <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
    <Heading title={module === "documents" ? "My documents" : module === "projects" ? "My projects" : "Notifications"} subtitle={module === "documents" ? "View files shared by HR." : undefined} />
    {module === "notifications" ? <View style={{flexDirection:"row",gap:8}}><Chip selected={!unread} onPress={()=>setUnread(false)}>All</Chip><Chip selected={unread} onPress={()=>setUnread(true)}>Unread</Chip></View> : null}
    {read.isError ? <Text style={{color:colors.error}}>{read.error.message}</Text> : null}{download.isError ? <Text style={{color:colors.error}}>{download.error.message}</Text> : null}
    {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={()=>void query.refetch()} /> : items.length ? items.map(item=><Panel key={item.id}>
      <Text variant="titleMedium" style={{fontWeight:"800"}}>{module==="documents"?item.original_filename:module==="projects"?item.name:item.title}</Text>
      {module==="notifications"?<><Status value={item.is_read?"read":"unread"} /><Notice>{item.message}</Notice><Notice>{new Date(item.created_at).toLocaleString("en-IN")}</Notice>{!item.is_read?<Button disabled={read.isPending} onPress={()=>read.mutate(item.id)}>Mark as read</Button>:null}</>:module==="projects"?<><Status value={item.status}/><DataLine label="Start" value={item.start_date}/><DataLine label="Due" value={item.due_date}/>{item.description?<Notice>{item.description}</Notice>:null}</>:<><DataLine label="Category" value={item.category}/><DataLine label="Size" value={`${Math.round(item.file_size/1024)} KB`}/>{item.description?<Notice>{item.description}</Notice>:null}<Button icon="download" mode="outlined" disabled={download.isPending} onPress={()=>download.mutate(item)}>{Platform.OS==="web"?"Download":"Open document"}</Button></>}
    </Panel>):<Panel><Empty text={`No ${module} to show.`} /></Panel>}
  </Screen>;
}

export default function ModuleScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const titles: Record<string,string> = { payroll:"Payslips",holidays:"Calendar",documents:"Documents",projects:"Projects",notifications:"Notifications" };
  return <><Stack.Screen options={{ title: titles[name] || "Services" }} />{name==="payroll"?<Payslips/>:name==="holidays"?<Calendar/>:name==="documents"||name==="projects"||name==="notifications"?<Records module={name}/>:<Screen><Empty text="Section not available." /></Screen>}</>;
}

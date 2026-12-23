import React, { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Chip, Searchbar, Text } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Heading, Loading, Notice, Panel, Screen, Status } from "../../components/ui";
export default function Tasks() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const query = useQuery({ queryKey: ["tasks"], queryFn: hrms.tasks });
  const projects = useQuery({ queryKey: ["projects"], queryFn: hrms.projects });
  const items = rowsOf(query.data);
  const matches = items.filter(t => (filter === "all" || (filter === "open" ? !["completed","cancelled"].includes(t.status) : t.status === filter)) && String(t.title).toLowerCase().includes(search.trim().toLowerCase()));
  return <Screen refreshing={query.isRefetching || projects.isRefetching} onRefresh={() => { void query.refetch(); void projects.refetch(); }}>
    <Heading title="My tasks" subtitle={query.isSuccess ? `${items.length} assigned tasks` : "Your assigned work"} />
    <Searchbar placeholder="Search tasks" value={search} onChangeText={setSearch} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{["all","open","completed"].map(f => <Chip key={f} selected={filter === f} onPress={() => setFilter(f)}>{f}</Chip>)}</View>
    {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : matches.length ? matches.map(t => <Panel key={t.id}><Text variant="titleMedium" style={{ fontWeight: "800" }}>{t.title}</Text><Status value={t.status} /><DataLine label="Priority" value={t.priority} /><DataLine label="Due" value={t.due_date} /><DataLine label="Project" value={rowsOf(projects.data).find(p => p.id === t.project_id)?.name || "—"} />{t.description ? <Notice>{t.description}</Notice> : null}</Panel>) : <Panel><Empty text="No matching tasks." /></Panel>}
    <Notice>Contact your manager to change task status.</Notice>
  </Screen>;
}

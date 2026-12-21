import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native-paper";
import { hrms, rowsOf } from "../../services/hrms";
import { DataLine, Empty, ErrorState, Panel, Screen, Section, Status } from "../../components/ui";
export default function Tasks() {
  const query = useQuery({ queryKey: ["tasks"], queryFn: hrms.tasks });
  const items = rowsOf(query.data);
  return <Screen><Section title="Assigned tasks">{query.isLoading ? <Panel><Text>Loading tasks…</Text></Panel> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : items.length ? items.map((t, i) => <Panel key={t.id || i}><Text variant="titleMedium" style={{ fontWeight: "700" }}>{t.title || t.task_name || "Task"}</Text><DataLine label="Status" value={<Status value={t.status} />} /><DataLine label="Priority" value={t.priority} /><DataLine label="Due" value={t.due_date} /><DataLine label="Project ID" value={t.project_id} />{t.description ? <Text style={{ marginTop: 8 }}>{t.description}</Text> : null}</Panel>) : <Panel><Empty text="No assigned tasks returned." /></Panel>}</Section><Panel><Text style={{ color: "#687187" }}>Employee accounts can read their assigned tasks. The backend does not grant task status updates to the employee role.</Text></Panel></Screen>;
}

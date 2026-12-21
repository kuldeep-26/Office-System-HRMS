import React from "react";
import { Button, Text } from "react-native-paper";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext";
import { hrms } from "../../services/hrms";
import { DataLine, ErrorState, Panel, Screen, Section } from "../../components/ui";
export default function Profile() {
  const { user, logout } = useAuth();
  const profile = useQuery({ queryKey: ["employee", user?.employee_id], queryFn: () => hrms.employee(user!.employee_id!), enabled: !!user?.employee_id });
  const e = profile.data;
  return <Screen><Section title="My profile">{!user?.employee_id ? <Panel><Text>This account is not linked to an employee record.</Text></Panel> : profile.isError ? <ErrorState error={profile.error} retry={() => void profile.refetch()} /> : <Panel><DataLine label="Employee code" value={e?.employee_code} /><DataLine label="Email" value={user.email} /><DataLine label="Phone" value={e?.phone_number} /><DataLine label="Department ID" value={e?.department_id} /><DataLine label="Designation ID" value={e?.designation_id} /><DataLine label="Branch ID" value={e?.branch_id} /><DataLine label="Joining date" value={e?.joining_date} /><DataLine label="Employment type" value={e?.employment_type} /><DataLine label="Reporting manager ID" value={e?.reporting_manager_id} /></Panel>}</Section><Panel><Text style={{ color: "#687187" }}>The existing employee API provides profile reads. It does not permit employee self-service profile edits or return joined department/designation names.</Text></Panel><Button mode="outlined" textColor="#b42318" onPress={() => void logout()}>Sign out</Button></Screen>;
}

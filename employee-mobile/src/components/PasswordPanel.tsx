import React, { useState } from "react";
import { View } from "react-native";
import { Button, HelperText, Text, TextInput, useTheme } from "react-native-paper";
import { apiClient } from "../services/api";

type Mode = "" | "forgot" | "reset" | "change";
type Props = { authenticated?: boolean; organizationId?: string; email?: string; onPasswordChanged?: () => void | Promise<void> };

export default function PasswordPanel({ authenticated = false, organizationId = "", email = "", onPasswordChanged }: Props) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>("");
  const [org, setOrg] = useState(organizationId);
  const [address, setAddress] = useState(email);
  const [token, setToken] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function open(value: Mode) {
    setMode(value); setError(""); setMessage(""); setFinished(false);
    setCurrent(""); setNext(""); setConfirm(""); setShow(false);
    if (value === "forgot") { setOrg(organizationId); setAddress(email); }
    if (value === "") setToken("");
  }

  async function submit() {
    setError(""); setMessage("");
    if (mode === "forgot" && (!/^(?:[a-f0-9]{24}|ORG_[0-9]{3,19})$/i.test(org.trim()) || !address.includes("@"))) {
      setError("Enter your organization ID and registered email."); return;
    }
    if (mode === "reset" && !/^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/.test(token.trim())) {
      setError("Paste the complete reset code from your email."); return;
    }
    if (mode !== "forgot" && (next.length < 15 || next.length > 128 || next !== confirm)) {
      setError("Use 15–128 characters and enter the same new password twice."); return;
    }
    if (mode === "change" && !current) { setError("Enter your current password."); return; }
    setBusy(true);
    try {
      const body = mode === "forgot" ? { scope: "organization", organization_id: org.trim(), email: address.trim() }
        : mode === "reset" ? { scope: "organization", token: token.trim(), new_password: next, confirm_password: confirm }
        : { current_password: current, new_password: next, confirm_password: confirm };
      const result = await apiClient.post<{ message: string }>("/password/" + mode, body,
        mode === "change" ? undefined : { headers: { "X-Skip-Auth": "true" } });
      setMessage(result.data.message);
      setCurrent(""); setNext(""); setConfirm(""); setShow(false);
      if (mode !== "forgot") { setToken(""); setFinished(true); }
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to complete request."); }
    finally { setBusy(false); }
  }

  return <View style={{ gap: 8, marginTop: 12 }}>
    {!mode && (authenticated ? <Button mode="outlined" icon="lock" onPress={() => open("change")}>Change password</Button>
      : <><Button onPress={() => open("forgot")}>Forgot password?</Button><Button onPress={() => open("reset")}>I have a reset code</Button></>)}
    {mode !== "" && <View style={{ gap: 10, padding: 14, backgroundColor: colors.surface, borderColor: colors.outlineVariant, borderWidth: 1, borderRadius: 12 }}>
      <Text variant="titleMedium" style={{ fontWeight: "700" }}>{mode === "forgot" ? "Recover your account" : mode === "reset" ? "Set a new password" : "Change your password"}</Text>
      {!!error && <HelperText type="error" visible>{error}</HelperText>}
      {!!message && <Text accessibilityLiveRegion="polite" style={{ color: colors.primary }}>{message}</Text>}
      {finished ? <Button mode="contained" onPress={async () => {
        try { await onPasswordChanged?.(); open(""); } catch { setError("Sign out and sign in again."); }
      }}>Return to sign in</Button> : <>
        {mode === "forgot" && <>
          <TextInput label="Organization ID" mode="outlined" value={org} onChangeText={setOrg} autoCapitalize="none" autoCorrect={false} maxLength={24} />
          <TextInput label="Registered email" mode="outlined" value={address} onChangeText={setAddress} autoComplete="email" keyboardType="email-address" autoCapitalize="none" />
          <Text variant="bodySmall">If eligible, you will receive a password reset code by email.</Text>
        </>}
        {mode === "reset" && <TextInput label="Reset code" mode="outlined" value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} maxLength={68} />}
        {mode === "change" && <TextInput label="Current password" mode="outlined" secureTextEntry={!show} value={current} onChangeText={setCurrent} autoCapitalize="none" maxLength={128} />}
        {mode !== "forgot" && <>
          <TextInput label="New password" mode="outlined" secureTextEntry={!show} value={next} onChangeText={setNext} autoCapitalize="none" maxLength={128} autoComplete="new-password" />
          <TextInput label="Confirm password" mode="outlined" secureTextEntry={!show} value={confirm} onChangeText={setConfirm} autoCapitalize="none" maxLength={128} />
          <Button onPress={() => setShow(v => !v)}>{show ? "Hide passwords" : "Show passwords"}</Button>
          <Text variant="bodySmall">Use a unique passphrase of at least 15 characters. All old sessions will be invalidated.</Text>
        </>}
        <Button mode="contained" onPress={submit} loading={busy} disabled={busy}>{mode === "forgot" ? "Send reset email" : "Update password"}</Button>
        {mode === "forgot" && !!message && <Button disabled={busy} onPress={() => open("reset")}>Enter reset code</Button>}
        <Button disabled={busy} onPress={() => open("")}>Cancel</Button>
      </>}
    </View>}
  </View>;
}

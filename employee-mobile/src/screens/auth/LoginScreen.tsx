import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Button, HelperText, Surface, Text, TextInput, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import PasswordPanel from "../../components/PasswordPanel";
import { useAuth } from "../../context/AuthContext";

const OBJECT_ID_REGEX = /^(?:[0-9a-f]{24}|ORG_[0-9]{3,19})$/i;

export default function LoginScreen() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const { login, isLoggingIn, loginError, clearLoginError } = useAuth();
  const [organizationId, setOrganizationId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState("");

  async function handleLogin() {
    setValidationError("");
    clearLoginError();

    const trimmedOrg = organizationId.trim();
    const trimmedEmail = email.trim();

    if (!OBJECT_ID_REGEX.test(trimmedOrg)) {
      setValidationError("Enter the organization code or existing ID.");
      return;
    }
    if (!trimmedEmail || (!trimmedEmail.includes("@") && !/^EMP_?[0-9]{1,25}$/i.test(trimmedEmail))) {
      setValidationError("Enter your work email or employee code.");
      return;
    }
    if (!password) {
      setValidationError("Please enter your password.");
      return;
    }

    const ok = await login({
      organization_id: trimmedOrg,
      email: trimmedEmail,
      password,
    });

    if (ok) {
      setPassword("");
    }
  }

  const displayedError = validationError || loginError;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>H</Text>
            </View>
            <View>
              <Text variant="titleLarge" style={styles.brandTitle}>
                Office HRMS
              </Text>
              <Text variant="labelSmall" style={styles.brandSub}>
                EMPLOYEE SELF-SERVICE
              </Text>
            </View>
          </View>

          <Surface style={styles.card} elevation={1}>
            <Text variant="headlineSmall" style={styles.heading}>
              Welcome back
            </Text>
            <Text variant="bodyMedium" style={styles.subtitle}>
              Sign in with your organization ID and employee credentials.
            </Text>

            <TextInput
              label="Organization ID"
              mode="outlined"
              value={organizationId}
              onChangeText={(text) => {
                setOrganizationId(text);
                setValidationError("");
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="ORG_001 or existing ID"
              style={styles.input}
            />

            <TextInput
              label="Email or employee code"
              mode="outlined"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setValidationError("");
              }}
              keyboardType="default"
              autoCapitalize="none"
              autoComplete="email"
              placeholder="employee@company.com or EMP_001"
              style={styles.input}
            />

            <TextInput
              label="Password"
              mode="outlined"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setValidationError("");
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password"
              right={
                <TextInput.Icon
                  icon={showPassword ? "eye-off" : "eye"}
                  onPress={() => setShowPassword((prev) => !prev)}
                />
              }
              style={styles.input}
            />

            {Boolean(displayedError) && (
              <HelperText type="error" visible style={styles.errorText}>
                {displayedError}
              </HelperText>
            )}

            <Button
              mode="contained"
              onPress={handleLogin}
              loading={isLoggingIn}
              disabled={isLoggingIn}
              style={styles.button}
              contentStyle={styles.buttonContent}
            >
              {isLoggingIn ? "Signing in..." : "Sign in"}
            </Button>
            <PasswordPanel organizationId={organizationId} email={email} />
          </Surface>

          <Text variant="bodySmall" style={styles.footer}>
            Connected to Office System HRMS
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: import("react-native-paper").MD3Theme["colors"]) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    color: colors.onPrimary,
    fontSize: 22,
    fontWeight: "800",
  },
  brandTitle: {
    fontWeight: "700",
    color: colors.onSurface,
  },
  brandSub: {
    color: colors.primary,
    letterSpacing: 1.2,
    fontWeight: "700",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 22,
  },
  heading: {
    fontWeight: "700",
    color: colors.onSurface,
    marginBottom: 6,
  },
  subtitle: {
    color: colors.onSurfaceVariant,
    marginBottom: 18,
  },
  input: {
    marginBottom: 12,
    backgroundColor: colors.surface,
  },
  errorText: {
    fontSize: 13,
    marginBottom: 6,
  },
  button: {
    marginTop: 8,
    borderRadius: 10,
  },
  buttonContent: {
    paddingVertical: 6,
  },
  footer: {
    textAlign: "center",
    color: colors.onSurfaceVariant,
    marginTop: 24,
  },
});

import React from "react";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import LoginScreen from "../screens/auth/LoginScreen";

export default function Login() {
  const { isRestoring } = useAuth();

  if (isRestoring) {
    return (
      <View style={{
        flex: 1,
        justifyContent: "center"
      }}>
        <ActivityIndicator />
      </View>
    );
  }

  return <LoginScreen />;
}
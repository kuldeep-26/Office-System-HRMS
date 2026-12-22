import { MD3LightTheme } from "react-native-paper";

export const appTheme = {
  ...MD3LightTheme,

  roundness: 5,

  colors: {
    ...MD3LightTheme.colors,

    primary: "#4F46E5",
    onPrimary: "#FFFFFF",
    primaryContainer: "#E0E7FF",

    secondary: "#172554",
    secondaryContainer: "#EEF2FF",

    background: "#F5F7FB",
    surface: "#FFFFFF",
    surfaceVariant: "#F1F5F9",

    error: "#DC2626",

    onSurface: "#101828",
    onSurfaceVariant: "#64748B",

    outline: "#CBD5E1",
  },
};
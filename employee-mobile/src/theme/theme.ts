import { MD3DarkTheme, MD3LightTheme } from "react-native-paper";

export function makeTheme(dark: boolean) {
  const base = dark ? MD3DarkTheme : MD3LightTheme;
  return {
    ...base,
    roundness: 4,
    colors: {
      ...base.colors,
      primary: dark ? "#A5B4FC" : "#4F46E5",
      onPrimary: dark ? "#1E1B4B" : "#FFFFFF",
      primaryContainer: dark ? "#303064" : "#E8E9FF",
      onPrimaryContainer: dark ? "#E0E7FF" : "#312E81",
      secondaryContainer: dark ? "#26364A" : "#E7EDF8",
      onSecondaryContainer: dark ? "#DCE8FA" : "#253552",
      background: dark ? "#101621" : "#F3F5F9",
      surface: dark ? "#192332" : "#FFFFFF",
      surfaceVariant: dark ? "#233044" : "#EAF0F6",
      onSurface: dark ? "#EFF3FA" : "#172033",
      onSurfaceVariant: dark ? "#ACBBD0" : "#56657A",
      outline: dark ? "#485970" : "#A6B4C5",
      outlineVariant: dark ? "#304055" : "#DEE5EF",
      error: dark ? "#FFB4AB" : "#B42318",
    },
  };
}
export const appTheme = makeTheme(false);

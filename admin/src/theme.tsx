import type { PropsWithChildren } from "react";
import { createTheme, DEFAULT_THEME, MantineProvider } from "@mantine/core";
import "@mantine/core/styles.layer.css";
import "@mantine/notifications/styles.layer.css";

const theme = createTheme({
  fontFamily:
    '"Inter Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  primaryColor: "brand",
  primaryShade: 6,
  defaultRadius: "md",
  colors: {
    brand: [
      "#f3f2ff",
      "#e7e5ff",
      "#cfcaff",
      "#aaa4ff",
      "#8c82ff",
      "#7163fc",
      "#5c4bea",
      "#5040d3",
      "#4131ad",
      "#352884",
    ],
    danger: DEFAULT_THEME.colors.red,
    success: DEFAULT_THEME.colors.green,
    warning: DEFAULT_THEME.colors.yellow,
    info: DEFAULT_THEME.colors.blue,
    secondary: DEFAULT_THEME.colors.gray,
  },
});

export function ThemeProvider({ children }: PropsWithChildren) {
  return (
    <MantineProvider theme={theme} forceColorScheme="light">
      {children}
    </MantineProvider>
  );
}

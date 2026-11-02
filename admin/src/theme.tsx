import type { PropsWithChildren } from "react";
import { createTheme, DEFAULT_THEME, MantineProvider } from "@mantine/core";
import "@mantine/core/styles.layer.css";
import "@mantine/notifications/styles.layer.css";

const theme = createTheme({
  fontFamily:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  primaryColor: "brand",
  primaryShade: 8,
  defaultRadius: "sm",
  colors: {
    brand: [
      "#ecfeff",
      "#cffafe",
      "#a5f3fc",
      "#67e8f9",
      "#22d3ee",
      "#06b6d4",
      "#0891b2",
      "#0e7490",
      "#155e75",
      "#164e63",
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
    <MantineProvider theme={theme} forceColorScheme="dark">
      {children}
    </MantineProvider>
  );
}

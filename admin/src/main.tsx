import React from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ModalsProvider } from "@mantine/modals";
import { ThemeProvider } from "./theme";
import App from "./App";
import { PanelLogin } from "./components/PanelLogin";
import { usePanelSession } from "./api/panelSession";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});

const router = createBrowserRouter([{ path: "*", element: <App /> }], {
  basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/",
});

function Panel() {
  const session = usePanelSession();
  React.useEffect(() => {
    if (!session) client.clear();
  }, [session]);
  return session ? <RouterProvider router={router} /> : <PanelLogin />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ModalsProvider>
          <Panel />
        </ModalsProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);

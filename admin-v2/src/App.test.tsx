import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./theme";
import App from "./App";

function renderApp(initialPath = "/") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <App />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("App Layout & Navigation", () => {
  it("renders VaiVarrer Admin header and brand", () => {
    renderApp();

    expect(screen.getByText("VaiVarrer Admin")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /toggle navigation/i }),
    ).toBeInTheDocument();
  });

  it("renders all 7 navigation links in the sidebar", () => {
    renderApp();

    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    const expectedLinks = [
      "Dashboard",
      "Sessões",
      "Licenças",
      "Servidores",
      "Analytics",
      "Auditoria",
      "Definições",
    ];

    for (const linkText of expectedLinks) {
      expect(
        within(nav).getByRole("link", { name: linkText }),
      ).toBeInTheDocument();
    }
  });

  it("renders the initial Dashboard route", () => {
    renderApp("/");

    expect(
      screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sessões Ativas")).toBeInTheDocument();
  });

  it("navigates to different pages when clicking sidebar links", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });

    // Navegar para Sessões
    await user.click(within(nav).getByRole("link", { name: "Sessões" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Sessões/i }),
    ).toBeInTheDocument();

    // Navegar para Licenças
    await user.click(within(nav).getByRole("link", { name: "Licenças" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Licenças/i }),
    ).toBeInTheDocument();

    // Navegar para Servidores
    await user.click(within(nav).getByRole("link", { name: "Servidores" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Servidores/i }),
    ).toBeInTheDocument();

    // Navegar para Analytics
    await user.click(within(nav).getByRole("link", { name: "Analytics" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Analytics/i }),
    ).toBeInTheDocument();

    // Navegar para Auditoria
    await user.click(within(nav).getByRole("link", { name: "Auditoria" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Auditoria/i }),
    ).toBeInTheDocument();

    // Navegar para Definições
    await user.click(within(nav).getByRole("link", { name: "Definições" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Definições/i }),
    ).toBeInTheDocument();

    // Voltar ao Dashboard
    await user.click(within(nav).getByRole("link", { name: "Dashboard" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
    ).toBeInTheDocument();
  });

  it("toggles the navigation burger state on click", async () => {
    const user = userEvent.setup();
    renderApp();

    const burger = screen.getByRole("button", { name: /toggle navigation/i });
    expect(burger).toHaveAttribute("aria-expanded", "false");

    await user.click(burger);
    expect(burger).toHaveAttribute("aria-expanded", "true");

    await user.click(burger);
    expect(burger).toHaveAttribute("aria-expanded", "false");
  });

  it("renders the SessaoDetail page for route /sessoes/:id", async () => {
    renderApp("/sessoes/sess-123");
    expect(
      await screen.findByRole("heading", { level: 1, name: /Sessão/i }),
    ).toBeInTheDocument();
  });
});

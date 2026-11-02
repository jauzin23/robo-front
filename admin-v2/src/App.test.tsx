import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "./theme";
import App from "./App";

describe("App", () => {
  it("renders VaiVarrer Admin header", () => {
    render(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
    );
    expect(screen.getByText("VaiVarrer")).toBeInTheDocument();
    expect(screen.getByText("Admin v2")).toBeInTheDocument();
  });
});

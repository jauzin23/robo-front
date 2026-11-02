import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);
Object.defineProperty(window, "matchMedia", {
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Configurar URL de API para isolamento dos testes locais
import.meta.env.VITE_API_URL = "http://127.0.0.1:3001";

// Stub predefinido para globalThis.fetch quando não mockado em testes
const defaultFetchStub = async (
  input: RequestInfo | URL,
  _init?: RequestInit,
) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  if (url.includes("/health")) {
    return new Response(
      JSON.stringify({ ok: true, ts: new Date().toISOString() }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  return new Response(JSON.stringify({ ok: true, rows: [], total: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

globalThis.fetch = defaultFetchStub as unknown as typeof fetch;

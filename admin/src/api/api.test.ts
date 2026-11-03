import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getApiUrl, setApiUrl, resolveImageUrl, api } from "./client";
import { SessaoSchema, SessionConfigSchema, sessaoKeys } from "./sessoes";
import { LicencaSchema, LicencaStatsSchema, licencaKeys } from "./licencas";
import { ServidorSchema, ModeloSchema, servidorKeys } from "./servidores";
import { DashboardStatsSchema, getDashboardStats, statsKeys } from "./stats";
import { LogAuditoriaSchema, auditoriaKeys } from "./auditoria";
import { IncidenteSegurancaSchema, segurancaKeys } from "./seguranca";

describe("API Layer: client.ts", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe("getApiUrl and setApiUrl", () => {
    it("returns default fallback when localStorage and env are empty", () => {
      const origEnv = import.meta.env.VITE_API_URL;
      delete (import.meta.env as any).VITE_API_URL;
      try {
        expect(getApiUrl()).toBe("");
      } finally {
        import.meta.env.VITE_API_URL = origEnv;
      }
    });

    it("returns VITE_API_URL from environment when configured", () => {
      expect(getApiUrl()).toBe("http://127.0.0.1:3001");
    });

    it("uses runtime window.__ENV__.apiUrl when provided", () => {
      window.__ENV__ = { apiUrl: "https://custom-runtime.example.com" };
      try {
        expect(getApiUrl()).toBe("https://custom-runtime.example.com");
      } finally {
        delete window.__ENV__;
      }
    });

    it("safely falls back to relative reverse proxy when client is on remote host and env points to localhost", () => {
      window.__ENV__ = { apiUrl: "http://localhost:3001" };
      const origLoc = window.location;
      // Simulate remote client IP accessing admin
      Object.defineProperty(window, "location", {
        value: { ...origLoc, hostname: "192.168.1.100", protocol: "http:" },
        configurable: true,
      });
      try {
        expect(getApiUrl()).toBe("");
      } finally {
        delete window.__ENV__;
        Object.defineProperty(window, "location", {
          value: origLoc,
          configurable: true,
        });
      }
    });

    it("uses manual override saved in localStorage", () => {
      setApiUrl("https://custom-api.vaivarrer.com");
      expect(getApiUrl()).toBe("https://custom-api.vaivarrer.com");
    });

    it("strips trailing slashes from manual override", () => {
      setApiUrl("https://custom-api.vaivarrer.com///");
      expect(getApiUrl()).toBe("https://custom-api.vaivarrer.com");
    });

    it("removes manual override when null or empty is passed", () => {
      setApiUrl("https://custom-api.vaivarrer.com");
      expect(getApiUrl()).toBe("https://custom-api.vaivarrer.com");
      setApiUrl(null);
      expect(getApiUrl()).toBe("http://127.0.0.1:3001");
    });
  });

  describe("resolveImageUrl", () => {
    it("returns null for null, undefined, or empty string", () => {
      expect(resolveImageUrl(null)).toBeNull();
      expect(resolveImageUrl(undefined)).toBeNull();
      expect(resolveImageUrl("   ")).toBeNull();
    });

    it("returns absolute URLs as-is", () => {
      expect(resolveImageUrl("https://cdn.example.com/logo.png")).toBe(
        "https://cdn.example.com/logo.png",
      );
      expect(resolveImageUrl("http://cdn.example.com/logo.png")).toBe(
        "http://cdn.example.com/logo.png",
      );
      expect(resolveImageUrl("data:image/png;base64,abc")).toBe(
        "data:image/png;base64,abc",
      );
      expect(resolveImageUrl("blob:http://localhost/123")).toBe(
        "blob:http://localhost/123",
      );
    });

    it("prepends getApiUrl() to relative paths", () => {
      setApiUrl("https://api.test.com");
      expect(resolveImageUrl("/uploads/logos/server.png")).toBe(
        "https://api.test.com/uploads/logos/server.png",
      );
      expect(resolveImageUrl("uploads/logos/server.png")).toBe(
        "https://api.test.com/uploads/logos/server.png",
      );
    });
  });

  describe("api fetch wrapper", () => {
    it("executes successful GET request and parses JSON", async () => {
      const mockData = { ok: true, items: [1, 2, 3] };
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const res = await api<{ ok: boolean; items: number[] }>("/admin/test");
      expect(res).toEqual(mockData);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:3001/admin/test",
        expect.objectContaining({
          method: "GET",
          headers: {},
        }),
      );
    });

    it("sends JSON body and Content-Type header on POST", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ created: true }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const payload = { name: "Test Server" };
      const res = await api<{ created: boolean }>(
        "/admin/servidores",
        "POST",
        payload,
      );
      expect(res).toEqual({ created: true });
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:3001/admin/servidores",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
    });

    it("handles 204 No Content gracefully", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(null, { status: 204 }),
      );

      const res = await api("/admin/sessoes/123", "DELETE");
      expect(res).toBeUndefined();
    });

    it("extracts error message from API response .error", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Sessão expirada ou inválida" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );

      await expect(api("/admin/sessoes/abc")).rejects.toThrow(
        "Sessão expirada ou inválida",
      );
    });

    it("extracts error message from API response .message", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Serviço em manutenção" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      );

      await expect(api("/admin/sessoes/abc")).rejects.toThrow(
        "Serviço em manutenção",
      );
    });

    it("handles network failure with descriptive error", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
        new Error("Failed to fetch"),
      );

      await expect(api("/admin/sessoes")).rejects.toThrow(
        /Não foi possível ligar ao servidor VaiVarrer/,
      );
    });
  });
});

describe("Zod Schemas & Query Keys", () => {
  it("validates SessaoSchema correctly", () => {
    const rawSessao = {
      id: "sess-1",
      inicio_em: "2026-11-01T12:00:00Z",
      fim_em: null,
      hwid: "HWID-1234",
      servidor: "Cidade Alta",
      nome_utilizador: "joao",
      utilizador_id: "u-1",
      duracao_segundos: 120,
      estado: "ativa",
      acoes_recolhidas: 42,
      acoes_restantes: 8,
      configuracao: {
        goalType: "cococount",
        goalValue: 50,
      },
    };

    const parsed = SessaoSchema.parse(rawSessao);
    expect(parsed.id).toBe("sess-1");
    expect(parsed.estado).toBe("ativa");
    expect(parsed.acoes_recolhidas).toBe(42);
    expect(parsed.configuracao?.goalValue).toBe(50);
  });

  it("validates SessionConfigSchema", () => {
    const cfg = {
      goalType: "time",
      goalTime: "02:00",
      notifyDiscord: true,
      cameraSensitivity: "1.5",
    };
    expect(SessionConfigSchema.parse(cfg)).toEqual(cfg);
  });

  it("validates LicencaSchema & LicencaStatsSchema", () => {
    const lic = {
      id: "u-100",
      nome_utilizador: "carlos",
      chave: "VV-XYZ-123",
      chave_tipo: "mensal",
      expira_em: "2026-12-01T00:00:00Z",
      criado_em: "2026-11-01T00:00:00Z",
      status: "ativa",
    };
    const parsedLic = LicencaSchema.parse(lic);
    expect(parsedLic.nome_utilizador).toBe("carlos");
    expect(parsedLic.bloqueado).toBe(false);

    const stats = {
      total: 10,
      ativas: 8,
      expiradas: 2,
      vitalicias: 3,
      com_hwid: 7,
    };
    expect(LicencaStatsSchema.parse(stats)).toEqual(stats);
  });

  it("validates ServidorSchema & ModeloSchema", () => {
    const mod = {
      id: "mod-1",
      version: "1.0.0",
      filename: "best.onnx",
      size_bytes: 52428800,
      is_latest: true,
      criado_em: "2026-11-01T00:00:00Z",
    };
    const parsedMod = ModeloSchema.parse(mod);
    expect(parsedMod.version).toBe("1.0.0");

    const srv = {
      id: "cidade-alta",
      name: "Cidade Alta RP",
      logo_url: "/uploads/logos/ca.png",
      ativo: true,
      modelos: [mod],
    };
    const parsedSrv = ServidorSchema.parse(srv);
    expect(parsedSrv.modelos?.length).toBe(1);
    expect(parsedSrv.ativo).toBe(true);
  });

  it("validates LogAuditoriaSchema and IncidenteSegurancaSchema", () => {
    const audit = {
      id: "audit-1",
      acao: "CRIAR_LICENCA",
      detalhes: JSON.stringify({ nome: "user1" }),
      criado_em: "2026-11-01T10:00:00Z",
      id_utilizador_afetado: "u-1",
      id_administrador: "admin-web",
    };
    expect(LogAuditoriaSchema.parse(audit).acao).toBe("CRIAR_LICENCA");

    const incidente = {
      id: "inc-1",
      tipo: "HWID_DIVERGENTE",
      id_utilizador: "u-1",
      nome_utilizador: "hacker",
      ts: "2026-11-01T10:05:00Z",
    };
    expect(IncidenteSegurancaSchema.parse(incidente).tipo).toBe(
      "HWID_DIVERGENTE",
    );
  });

  it("validates DashboardStatsSchema", () => {
    const statsData = {
      licencasTotal: 25,
      licencasAtivas: 20,
      sessoesAtivas: 5,
      servidoresTotal: 4,
      modelosTotal: 8,
      cocosTotais: 1420,
      cocosSemana: 380,
      mediaCocosPerSessao: 45.5,
      tempoTotalSegundos: 36000,
    };
    const parsed = DashboardStatsSchema.parse(statsData);
    expect(parsed.cocosTotais).toBe(1420);
    expect(parsed.mediaCocosPerSessao).toBe(45.5);
  });

  it("exports valid hierarchical query keys for all modules", () => {
    expect(sessaoKeys.all).toEqual(["sessoes"]);
    expect(sessaoKeys.list({ ativas_only: true })).toEqual([
      "sessoes",
      "list",
      { ativas_only: true },
    ]);
    expect(sessaoKeys.detail("s-1")).toEqual(["sessoes", "detail", "s-1"]);

    expect(licencaKeys.all).toEqual(["licencas"]);
    expect(licencaKeys.stats()).toEqual(["licencas", "stats"]);

    expect(servidorKeys.all).toEqual(["servidores"]);
    expect(auditoriaKeys.all).toEqual(["auditoria"]);
    expect(segurancaKeys.all).toEqual(["seguranca"]);
    expect(statsKeys.dashboard()).toEqual(["stats", "dashboard"]);
  });
});

describe("getDashboardStats fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns data from /admin/stats/dashboard when available", async () => {
    const mockStats = {
      licencasTotal: 10,
      licencasAtivas: 8,
      sessoesAtivas: 3,
      servidoresTotal: 2,
      modelosTotal: 4,
      cocosTotais: 500,
      cocosSemana: 120,
      mediaCocosPerSessao: 25.0,
      tempoTotalSegundos: 12000,
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockStats), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await getDashboardStats();
    expect(result).toEqual(mockStats);
  });

  it("falls back to individual endpoints when /admin/stats/dashboard returns 404", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/admin/stats/dashboard")) {
        return new Response(JSON.stringify({ error: "Not Found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (urlStr.includes("/admin/licencas/stats")) {
        return new Response(
          JSON.stringify({
            total: 15,
            ativas: 12,
            expiradas: 3,
            vitalicias: 2,
            com_hwid: 10,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (urlStr.includes("/admin/sessoes?limit=1&ativas_only=true")) {
        return new Response(
          JSON.stringify({
            rows: [],
            total: 6,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (urlStr.includes("/admin/servidores")) {
        return new Response(
          JSON.stringify([
            {
              id: "s1",
              name: "Server 1",
              ativo: true,
              modelos: [
                {
                  id: "m1",
                  version: "1.0",
                  filename: "a.onnx",
                  size_bytes: 100,
                  is_latest: true,
                  criado_em: "2026-01-01",
                },
              ],
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    });

    const result = await getDashboardStats();
    expect(result.licencasTotal).toBe(15);
    expect(result.licencasAtivas).toBe(12);
    expect(result.sessoesAtivas).toBe(6);
    expect(result.servidoresTotal).toBe(1);
    expect(result.modelosTotal).toBe(1);
    expect(result.cocosTotais).toBe(0);
  });
});

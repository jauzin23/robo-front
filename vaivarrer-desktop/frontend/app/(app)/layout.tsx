"use client";

import type React from "react";
import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Events } from "@wailsio/runtime";
import {
  verifyOrRestoreSession,
  clienteMe,
  clearClientTokens,
  getClientAccessToken,
  LICENSE_EXPIRED_EVENT,
  emitProfileUpdated,
} from "@/lib/api";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const hasSavedToken = () => {
    if (typeof window === "undefined") return false;
    try {
      return !!(
        getClientAccessToken() ||
        sessionStorage.getItem("cliente_session_access_token")
      );
    } catch {
      return false;
    }
  };

  const [allowed, setAllowed] = useState(hasSavedToken);
  const [checked, setChecked] = useState(hasSavedToken);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const isExpellingRef = useRef(false);

  const handleExpulsion = useCallback(
    async (message?: string) => {
      if (isExpellingRef.current) return;
      isExpellingRef.current = true;

      // Parar qualquer bot em execução imediatamente
      try {
        const { Stop: StopBot } =
          await import("@/bindings/vaivarrer-desktop/backend/bot/service");
        await StopBot();
      } catch (_) {}

      // Fechar sessão em aberto no backend
      try {
        const { CloseOpenSessionBestEffort } =
          await import("@/bindings/vaivarrer-desktop/backend/auth/service");
        await CloseOpenSessionBestEffort();
      } catch (_) {}

      await clearClientTokens();
      setAllowed(false);

      // Notificação padrão do shadcn (sonner)
      toast.error("Licença Suspensa", {
        description:
          message ||
          "A tua licença expirou ou foi suspensa. Por favor, autentica-te novamente.",
        duration: 6000,
      });

      router.replace("/login");
      isExpellingRef.current = false;
    },
    [router],
  );

  const checkAuth = useCallback(async () => {
    setIsRetrying(true);
    setNetworkError(null);

    const res = await verifyOrRestoreSession();
    setIsRetrying(false);

    if (res.success) {
      setAllowed(true);
      setChecked(true);
      emitProfileUpdated();
      return;
    }

    if (res.reason === "network_error") {
      // NÃO apagar o cofre seguro! Mantém as credenciais salvas no DPAPI
      setNetworkError(res.error || "Não foi possível contactar o servidor.");
      setAllowed(false);
      setChecked(true);
      return;
    }

    // Erro definitivo de autenticação (não autorizado / sem licença ativa)
    await clearClientTokens();
    setAllowed(false);
    setChecked(true);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const unsubscribe = Events.On("bot:screenshot-requested", () => {
      toast.info("Um administrador pediu uma captura de ecrã.");
    });
    return () => unsubscribe();
  }, []);

  // Reconectar automaticamente quando a rede voltar
  useEffect(() => {
    const handleOnline = () => {
      if (networkError || !allowed) {
        void checkAuth();
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [networkError, allowed, checkAuth]);

  // Ouvinte global para expulsão em tempo real vinda de qualquer chamada da API
  useEffect(() => {
    const onLicenseExpired = (event: any) => {
      const msg = event?.detail?.message;
      void handleExpulsion(msg);
    };

    window.addEventListener(LICENSE_EXPIRED_EVENT, onLicenseExpired);
    return () => {
      window.removeEventListener(LICENSE_EXPIRED_EVENT, onLicenseExpired);
    };
  }, [handleExpulsion]);

  // Verificação periódica em segundo plano da validade da licença (a cada 60 segundos)
  useEffect(() => {
    if (!allowed) return;

    const interval = setInterval(async () => {
      try {
        await clienteMe();
      } catch (err: any) {
        const msg = err?.message || "";
        if (
          msg.includes("expirou") ||
          msg.includes("LICENSE_EXPIRED") ||
          msg.includes("ACCOUNT_SUSPENDED")
        ) {
          void handleExpulsion(msg);
        }
        // Se for erro temporário de rede, não expulsa o utilizador
      }
    }, 60_000);

    return () => clearInterval(interval);
  }, [allowed, handleExpulsion]);

  if (networkError && !allowed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-sm text-muted-foreground font-sans select-none">
        <div className="flex flex-col items-center max-w-sm text-center gap-4 border border-border/60 bg-card/40 p-8 rounded-xl backdrop-blur-sm shadow-sm">
          <img
            src="/app-logo.png"
            alt="VaiVarrer"
            className="size-12 object-contain opacity-70"
          />
          <div className="space-y-1">
            <h2 className="text-base font-medium text-foreground">
              Sem ligação ao servidor
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Verifica se tens ligação à internet e tenta novamente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void checkAuth()}
            disabled={isRetrying}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isRetrying ? (
              <div className="size-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
            ) : null}
            <span>{isRetrying ? "A reconectar..." : "Tentar novamente"}</span>
          </button>
        </div>
      </div>
    );
  }

  if (!checked || !allowed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background text-sm text-muted-foreground font-sans select-none">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/app-logo.png"
            alt="VaiVarrer"
            className="size-10 object-contain opacity-80 animate-pulse"
          />
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span>A autenticar...</span>
          </div>
        </div>
      </div>
    );
  }

  return <main className="w-full min-h-full flex flex-col">{children}</main>;
}

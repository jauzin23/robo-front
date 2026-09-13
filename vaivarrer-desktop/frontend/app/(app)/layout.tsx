"use client";

import type React from "react";
import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  restoreSession,
  clienteMe,
  clearClientTokens,
  getClientAccessToken,
  LICENSE_EXPIRED_EVENT,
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
  const isExpellingRef = useRef(false);

  const handleExpulsion = useCallback(
    async (message?: string) => {
      if (isExpellingRef.current) return;
      isExpellingRef.current = true;

      // Parar qualquer bot em execução imediatamente
      try {
        const { Stop: StopBot } = await import(
          "@/bindings/vaivarrer-desktop/backend/bot/service"
        );
        await StopBot();
      } catch (_) {}

      // Fechar sessão em aberto no backend
      try {
        const { CloseOpenSessionBestEffort } = await import(
          "@/bindings/vaivarrer-desktop/backend/auth/service"
        );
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

  useEffect(() => {
    async function checkAuth() {
      let ok = false;
      try {
        await clienteMe();
        ok = true;
      } catch (err: any) {
        const errMsg = err?.message || "";
        if (
          errMsg.includes("expirou") ||
          errMsg.includes("LICENSE_EXPIRED") ||
          errMsg.includes("ACCOUNT_SUSPENDED")
        ) {
          await handleExpulsion(errMsg);
          setChecked(true);
          return;
        }
        ok = await restoreSession();
      }

      if (!ok) {
        await clearClientTokens();
        setAllowed(false);
        router.replace("/login");
      } else {
        setAllowed(true);
      }
      setChecked(true);
    }
    void checkAuth();
  }, [router, handleExpulsion]);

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
      }
    }, 60_000);

    return () => clearInterval(interval);
  }, [allowed, handleExpulsion]);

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

  return (
    <main className="w-full min-h-full flex flex-col">
      {children}
    </main>
  );
}

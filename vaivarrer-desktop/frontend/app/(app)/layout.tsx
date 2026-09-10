"use client";

import type React from "react";
import { useEffect, useState, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import {
  restoreSession,
  clienteMe,
  clearClientTokens,
  getClientAccessToken,
  LICENSE_EXPIRED_EVENT,
} from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ShieldAlert, LogOut, Lock } from "lucide-react";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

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

  // Expulsion state
  const [isExpiredModalOpen, setIsExpiredModalOpen] = useState(false);
  const [expiredMessage, setExpiredMessage] = useState(
    "A tua licença de utilização expirou ou foi revogada pelo administrador.",
  );
  const isExpellingRef = useRef(false);

  const handleExpulsion = useCallback(
    async (message?: string) => {
      if (isExpellingRef.current) return;
      isExpellingRef.current = true;

      if (message) {
        setExpiredMessage(message);
      }

      // Parar qualquer bot em execução imediatamente
      try {
        const { Stop: StopBot } = await import("@/bindings/vaivarrer-desktop/backend/bot/service");
        await StopBot();
      } catch (_) {}

      // Fechar sessão em aberto no backend
      try {
        const { CloseOpenSessionBestEffort } = await import("@/bindings/vaivarrer-desktop/backend/auth/service");
        await CloseOpenSessionBestEffort();
      } catch (_) {}

      setIsExpiredModalOpen(true);
    },
    [],
  );

  const handleConfirmExpulsion = async () => {
    await clearClientTokens();
    setIsExpiredModalOpen(false);
    isExpellingRef.current = false;
    router.replace("/login");
  };

  useEffect(() => {
    async function checkAuth() {
      let ok = false;
      try {
        await clienteMe();
        ok = true;
      } catch (err: any) {
        const errMsg = err?.message || "";
        if (errMsg.includes("expirou") || errMsg.includes("LICENSE_EXPIRED")) {
          handleExpulsion(errMsg);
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
    checkAuth();
  }, [router, handleExpulsion]);

  // Ouvinte global para expulsão em tempo real vinda de qualquer chamada da API
  useEffect(() => {
    const onLicenseExpired = (event: any) => {
      const msg = event?.detail?.message;
      handleExpulsion(msg);
    };

    window.addEventListener(LICENSE_EXPIRED_EVENT, onLicenseExpired);
    return () => {
      window.removeEventListener(LICENSE_EXPIRED_EVENT, onLicenseExpired);
    };
  }, [handleExpulsion]);

  // Verificação periódica em segundo plano da validade da licença (a cada 60 segundos)
  useEffect(() => {
    if (!allowed || isExpiredModalOpen) return;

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
          handleExpulsion(msg);
        }
      }
    }, 60_000);

    return () => clearInterval(interval);
  }, [allowed, isExpiredModalOpen, handleExpulsion]);

  if (!checked || (!allowed && !isExpiredModalOpen)) {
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
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background">
      <AppHeader />
      <main className="flex-1 min-h-0 w-full overflow-y-auto">
        {children}
      </main>

      {/* Modal de Expulsão Não-Dismissível por Licença Expirada */}
      <Dialog
        open={isExpiredModalOpen}
        onOpenChange={() => {
          // Não permitir fechar clicando fora ou no backdrop
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-md border-destructive/30 bg-card/95 backdrop-blur-md"
        >
          <DialogHeader className="flex flex-col items-center gap-3 text-center sm:text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive ring-8 ring-destructive/5">
              <ShieldAlert className="size-6" />
            </div>
            <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
              Acesso Suspenso: Licença Expirada
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed max-w-xs">
              {expiredMessage}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-border/60 bg-muted/40 p-3.5 text-xs text-muted-foreground flex items-start gap-2.5">
            <Lock className="size-4 text-destructive shrink-0 mt-0.5" />
            <p>
              Qualquer processo do bot em segundo plano foi interrompido por segurança. Para reativar o acesso, contacta o administrador ou renova o teu plano.
            </p>
          </div>

          <DialogFooter className="mt-2 sm:justify-center">
            <Button
              variant="destructive"
              className="w-full gap-2 font-semibold shadow-xs"
              onClick={handleConfirmExpulsion}
            >
              <LogOut className="size-4" />
              Sair e Voltar ao Login
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

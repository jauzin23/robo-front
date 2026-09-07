"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { restoreSession, clienteMe, clearClientTokens } from "@/lib/api";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      let ok = false;
      try {
        await clienteMe();
        ok = true;
      } catch {
        ok = await restoreSession();
      }

      if (!ok) {
        await clearClientTokens();
        router.replace("/login");
      } else {
        setAllowed(true);
      }
      setChecked(true);
    }
    checkAuth();
  }, [router]);

  if (!checked || !allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground font-sans">
        <div className="flex items-center gap-2.5">
          <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>A verificar sessão...</span>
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
    </div>
  );
}

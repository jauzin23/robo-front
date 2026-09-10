"use client";

import { useEffect, useState } from "react";
import { ActivityLog } from "@/components/control-center/activity-log";
import { StartControl } from "@/components/control-center/start-control";
import { clienteMe, getCachedProfile } from "@/lib/api";
import { AuroraText } from "@/components/ui/aurora-text";
import { Skeleton } from "@/components/ui/skeleton";

export default function ControlCenterPage() {
  const cached = getCachedProfile();
  const [nome, setNome] = useState(() => cached?.nome_utilizador ?? "");
  const [loading, setLoading] = useState(() => !cached);

  useEffect(() => {
    void clienteMe()
      .then((me) => {
        setNome(me.nome_utilizador);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-6xl xl:max-w-7xl flex-1 flex-col gap-6 px-6 sm:px-8 py-6">
      <div className="flex flex-col gap-1.5 pt-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex flex-wrap items-baseline gap-2">
          Bem-vindo,{" "}
          {loading ? (
            <Skeleton className="h-8 w-36 rounded-md inline-block" />
          ) : (
            <AuroraText>
              {nome || "Utilizador"}
            </AuroraText>
          )}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Inicia o agente de automação e vê o histórico das tuas sessões.
        </p>
      </div>

      <StartControl />

      <ActivityLog />
    </div>
  );
}

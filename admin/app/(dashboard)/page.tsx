"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";
import { KeyRound, Server, Activity, ArrowUpRight } from "lucide-react";
import Link from "next/link";

export default function DashboardPage() {
  const [stats, setStats] = useState({
    licencasTotal: 0,
    sessoesAtivas: 0,
    servidoresTotal: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadStats() {
      try {
        const [licRes, sessRes, servRes] = await Promise.all([
          apiGet("/admin/licencas?limit=1"),
          apiGet("/admin/sessoes?ativas_only=true&limit=1"),
          apiGet("/admin/servidores"),
        ]);

        setStats({
          licencasTotal: licRes.total ?? 0,
          sessoesAtivas: sessRes.total ?? 0,
          servidoresTotal: Array.isArray(servRes) ? servRes.length : 0,
        });
      } catch (err: any) {
        setError(err.message || "Erro ao carregar estatísticas");
      } finally {
        setLoading(false);
      }
    }

    loadStats();
  }, []);

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Visão Geral</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Estatísticas e estado geral do sistema VaiVarrer.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/50 border border-red-800/50 text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CardStat
          title="Total de Licenças"
          value={loading ? "..." : stats.licencasTotal}
          icon={KeyRound}
          href="/licencas"
          color="emerald"
        />
        <CardStat
          title="Sessões Ativas Agora"
          value={loading ? "..." : stats.sessoesAtivas}
          icon={Activity}
          href="/sessoes"
          color="cyan"
        />
        <CardStat
          title="Servidores Ativos"
          value={loading ? "..." : stats.servidoresTotal}
          icon={Server}
          href="/servidores"
          color="purple"
        />
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 space-y-4">
        <h2 className="text-lg font-semibold text-zinc-200">Arquitetura de Segurança</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-zinc-400">
          <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800/60 space-y-1">
            <div className="font-semibold text-emerald-400 font-mono text-xs">MODEL ENCRYPTION (PER EXECUTION)</div>
            <p>Os ficheiros .pt são encriptados com chave one-time por sessão e injetados via RAM no bot Python (Zero-Disk Footprint).</p>
          </div>
          <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800/60 space-y-1">
            <div className="font-semibold text-emerald-400 font-mono text-xs">HWID LOCK & LICENSE TRACKING</div>
            <p>Cada licença fica associada ao UUID da máquina cliente. Sessões concorrentes ou inválidas são bloqueadas automaticamente.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CardStat({
  title,
  value,
  icon: Icon,
  href,
  color,
}: {
  title: string;
  value: string | number;
  icon: any;
  href: string;
  color: string;
}) {
  return (
    <Link
      href={href}
      className="group p-6 rounded-xl border border-zinc-800 bg-zinc-900/50 hover:bg-zinc-800/40 transition-all flex flex-col justify-between"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-zinc-400">{title}</span>
        <div className="p-2 rounded-lg bg-zinc-800/60 group-hover:text-emerald-400 transition-colors">
          <Icon className="h-5 w-5 text-zinc-300" />
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between">
        <span className="text-3xl font-bold font-mono tracking-tight text-white">{value}</span>
        <span className="text-xs text-zinc-500 group-hover:text-emerald-400 flex items-center gap-1 transition-colors">
          Ver detalhes <ArrowUpRight className="h-3 w-3" />
        </span>
      </div>
    </Link>
  );
}

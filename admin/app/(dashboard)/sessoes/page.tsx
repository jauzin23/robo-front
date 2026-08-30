"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";
import { Activity, Clock, ShieldCheck } from "lucide-react";

interface Sessao {
  id: string;
  nome_utilizador: string;
  utilizador_id: string;
  servidor: string;
  hwid: string;
  inicio_em: string;
  duracao_segundos: number;
  estado: string;
}

export default function SessoesPage() {
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [loading, setLoading] = useState(true);
  const [ativasOnly, setAtivasOnly] = useState(false);
  const [error, setError] = useState("");

  async function loadSessoes() {
    try {
      setLoading(true);
      const url = `/admin/sessoes?limit=100${ativasOnly ? "&ativas_only=true" : ""}`;
      const res = await apiGet(url);
      setSessoes(res.rows || []);
      setError("");
    } catch (err: any) {
      setError(err.message || "Falha ao carregar sessões");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSessoes();
  }, [ativasOnly]);

  function formatDuracao(segundos: number) {
    const mins = Math.floor(segundos / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${segundos % 60}s`;
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Histórico de Sessões</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Monitorize a utilização em tempo real e sessões anteriores.
          </p>
        </div>

        <label className="flex items-center gap-2 cursor-pointer text-sm text-zinc-300 select-none">
          <input
            type="checkbox"
            checked={ativasOnly}
            onChange={(e) => setAtivasOnly(e.target.checked)}
            className="rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
          />
          Mostrar apenas ativas
        </label>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/50 border border-red-800/50 text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-zinc-300">
            <thead className="bg-zinc-900/80 text-xs font-mono uppercase text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="px-6 py-3.5">Utilizador</th>
                <th className="px-6 py-3.5">Servidor</th>
                <th className="px-6 py-3.5">Início</th>
                <th className="px-6 py-3.5">Duração</th>
                <th className="px-6 py-3.5">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    A carregar sessões...
                  </td>
                </tr>
              ) : sessoes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    Nenhuma sessão registada.
                  </td>
                </tr>
              ) : (
                sessoes.map((s) => (
                  <tr key={s.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-zinc-100">{s.nome_utilizador}</div>
                      <div className="text-xs font-mono text-zinc-500">{s.utilizador_id}</div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-zinc-300">
                      {s.servidor || "Desconhecido"}
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-zinc-400">
                      {new Date(s.inicio_em).toLocaleString("pt-PT")}
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-zinc-300">
                      {formatDuracao(s.duracao_segundos)}
                    </td>
                    <td className="px-6 py-4">
                      {s.estado === "ativa" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-emerald-950/60 text-emerald-400 border border-emerald-800/50">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                          Em execução
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-zinc-800/60 text-zinc-400 border border-zinc-700/50">
                          Terminada
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

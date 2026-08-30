"use client";

import { useEffect, useState } from "react";
import { apiGet, apiPost, apiDelete, apiPatch } from "@/lib/api";
import { KeyRound, Plus, RefreshCw, Trash2, Copy, Check } from "lucide-react";

interface Licenca {
  id: string;
  nome_utilizador: string;
  hwid: string | null;
  chave: string;
  chave_tipo: string;
  expira_em: string | null;
  criado_em: string;
}

export default function LicencasPage() {
  const [licencas, setLicencas] = useState<Licenca[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form modal state
  const [showModal, setShowModal] = useState(false);
  const [nomeUtilizador, setNomeUtilizador] = useState("");
  const [tipo, setTipo] = useState("vitalicio");
  const [discordId, setDiscordId] = useState("");
  const [creating, setCreating] = useState(false);

  async function loadLicencas() {
    try {
      setLoading(true);
      const res = await apiGet("/admin/licencas?limit=100");
      setLicencas(res.rows || []);
      setError("");
    } catch (err: any) {
      setError(err.message || "Falha ao carregar licenças");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLicencas();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!nomeUtilizador) return;

    try {
      setCreating(true);
      await apiPost("/admin/licencas", {
        nome_utilizador: nomeUtilizador,
        tipo,
        discord_id: discordId || undefined,
      });
      setShowModal(false);
      setNomeUtilizador("");
      setDiscordId("");
      setTipo("vitalicio");
      loadLicencas();
    } catch (err: any) {
      alert("Erro ao criar licença: " + err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleRevocar(id: string) {
    if (!confirm("Tem a certeza que deseja revogar esta licença?")) return;
    try {
      await apiDelete(`/admin/licencas/${id}`);
      loadLicencas();
    } catch (err: any) {
      alert("Erro: " + err.message);
    }
  }

  async function handleResetHwid(id: string) {
    try {
      await apiPatch(`/admin/licencas/${id}/reset-hwid`);
      loadLicencas();
    } catch (err: any) {
      alert("Erro: " + err.message);
    }
  }

  async function handleRenovar(id: string) {
    try {
      await apiPatch(`/admin/licencas/${id}/renovar`, { tipo: "um_mes" });
      loadLicencas();
    } catch (err: any) {
      alert("Erro: " + err.message);
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(text);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Gestão de Licenças</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Crie, renove e gira chaves de acesso para os utilizadores.
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition-colors shadow-lg shadow-emerald-500/10"
        >
          <Plus className="h-4 w-4" /> Nova Licença
        </button>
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
                <th className="px-6 py-3.5">Utilizador / ID</th>
                <th className="px-6 py-3.5">Chave</th>
                <th className="px-6 py-3.5">HWID</th>
                <th className="px-6 py-3.5">Tipo</th>
                <th className="px-6 py-3.5">Validade</th>
                <th className="px-6 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-zinc-500">
                    A carregar licenças...
                  </td>
                </tr>
              ) : licencas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-zinc-500">
                    Nenhuma licença encontrada.
                  </td>
                </tr>
              ) : (
                licencas.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-zinc-100">{item.nome_utilizador}</div>
                      <div className="text-xs font-mono text-zinc-500">{item.id}</div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs">
                      <div className="flex items-center gap-2">
                        <span className="bg-zinc-950 px-2 py-1 rounded border border-zinc-800 text-emerald-400">
                          {item.chave.slice(0, 12)}...
                        </span>
                        <button
                          onClick={() => copyToClipboard(item.chave)}
                          className="text-zinc-500 hover:text-zinc-300 transition-colors"
                          title="Copiar Chave"
                        >
                          {copiedKey === item.chave ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs">
                      {item.hwid ? (
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-400">{item.hwid.slice(0, 10)}...</span>
                          <button
                            onClick={() => handleResetHwid(item.id)}
                            className="text-xs text-amber-500 hover:underline"
                            title="Reset HWID"
                          >
                            Reset
                          </button>
                        </div>
                      ) : (
                        <span className="text-zinc-600 italic">Livre</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-mono font-medium ${
                          item.chave_tipo === "vitalicio"
                            ? "bg-purple-950/60 text-purple-400 border border-purple-800/40"
                            : "bg-blue-950/60 text-blue-400 border border-blue-800/40"
                        }`}
                      >
                        {item.chave_tipo}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-zinc-400">
                      {item.expira_em
                        ? new Date(item.expira_em).toLocaleDateString("pt-PT")
                        : "Vitalício"}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => handleRenovar(item.id)}
                        className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 transition-colors"
                        title="Renovar 1 Mês"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleRevocar(item.id)}
                        className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-red-400 transition-colors"
                        title="Revogar Licença"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Criar Licença */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold text-zinc-100">Criar Nova Licença</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Nome do Utilizador *
                </label>
                <input
                  type="text"
                  required
                  value={nomeUtilizador}
                  onChange={(e) => setNomeUtilizador(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                  placeholder="ex: João Silva"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Tipo de Licença
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="vitalicio">Vitalício</option>
                  <option value="um_mes">1 Mês</option>
                  <option value="uma_semana">1 Semana</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Discord ID (Opcional)
                </label>
                <input
                  type="text"
                  value={discordId}
                  onChange={(e) => setDiscordId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 font-mono text-xs"
                  placeholder="ex: 1234567890"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm text-zinc-300 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition-colors"
                >
                  {creating ? "A criar..." : "Criar Licença"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

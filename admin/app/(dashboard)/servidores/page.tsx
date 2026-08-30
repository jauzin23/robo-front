"use client";

import { useEffect, useState } from "react";
import { apiGet, apiPost, apiDelete } from "@/lib/api";
import { Server, Plus, Upload, Trash2, Cpu, CheckCircle } from "lucide-react";

interface Modelo {
  id: string;
  version: string;
  filename: string;
  size_bytes: number;
  is_latest: boolean;
  criado_em: string;
}

interface Servidor {
  id: string;
  name: string;
  logo_url: string | null;
  ativo: boolean;
  modelos: Modelo[] | null;
}

export default function ServidoresPage() {
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Modal Novo Servidor
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverId, setServerId] = useState("");
  const [serverName, setServerName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  // Modal Upload Modelo
  const [uploadServerId, setUploadServerId] = useState<string | null>(null);
  const [modelVersion, setModelVersion] = useState("1.0.0");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  async function loadServidores() {
    try {
      setLoading(true);
      const res = await apiGet("/admin/servidores");
      setServidores(res || []);
      setError("");
    } catch (err: any) {
      setError(err.message || "Falha ao carregar servidores");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadServidores();
  }, []);

  async function handleCreateServer(e: React.FormEvent) {
    e.preventDefault();
    if (!serverId || !serverName) return;

    try {
      await apiPost("/admin/servidores", {
        id: serverId.toLowerCase().trim(),
        name: serverName,
        logo_url: logoUrl || null,
      });
      setShowServerModal(false);
      setServerId("");
      setServerName("");
      setLogoUrl("");
      loadServidores();
    } catch (err: any) {
      alert("Erro ao criar servidor: " + err.message);
    }
  }

  async function handleUploadModel(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadServerId || !selectedFile || !modelVersion) return;

    try {
      setUploading(true);
      const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
      const buffer = await selectedFile.arrayBuffer();

      const res = await fetch(
        `${API_URL}/admin/servidores/${uploadServerId}/modelos/upload?version=${modelVersion}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
          },
          body: buffer,
        }
      );

      if (!res.ok) {
        throw new Error(await res.text());
      }

      setUploadServerId(null);
      setSelectedFile(null);
      setModelVersion("1.0.0");
      loadServidores();
    } catch (err: any) {
      alert("Erro no upload do modelo: " + err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteModel(serverId: string, modelId: string) {
    if (!confirm("Tem a certeza que quer apagar este modelo?")) return;
    try {
      await apiDelete(`/admin/servidores/${serverId}/modelos/${modelId}`);
      loadServidores();
    } catch (err: any) {
      alert("Erro: " + err.message);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Servidores GTA & Modelos AI</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Gira os servidores suportados e faça upload dos modelos encriptados (.pt).
          </p>
        </div>

        <button
          onClick={() => setShowServerModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition-colors shadow-lg shadow-emerald-500/10"
        >
          <Plus className="h-4 w-4" /> Novo Servidor
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/50 border border-red-800/50 text-red-300 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-zinc-500">A carregar servidores...</div>
      ) : servidores.length === 0 ? (
        <div className="text-center py-12 text-zinc-500">Nenhum servidor registado.</div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {servidores.map((srv) => (
            <div
              key={srv.id}
              className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-300 font-bold font-mono">
                    {srv.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                      {srv.name}
                      <span className="text-xs font-mono text-zinc-500 font-normal">({srv.id})</span>
                    </h2>
                    <span className="text-xs text-emerald-400 flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span> Ativo
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => setUploadServerId(srv.id)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors border border-zinc-700/50"
                >
                  <Upload className="h-3.5 w-3.5" /> Upload Modelo (.pt)
                </button>
              </div>

              {/* Lista de Modelos */}
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-mono text-zinc-400 uppercase tracking-wider">
                  Modelos Treinados (.pt)
                </h3>
                {!srv.modelos || srv.modelos.length === 0 ? (
                  <p className="text-xs text-zinc-600 italic">Nenhum modelo associado.</p>
                ) : (
                  <div className="divide-y divide-zinc-800/40 border border-zinc-800/60 rounded-lg bg-zinc-950/40">
                    {srv.modelos.map((mod) => (
                      <div
                        key={mod.id}
                        className="flex items-center justify-between p-3 text-xs font-mono"
                      >
                        <div className="flex items-center gap-3">
                          <Cpu className="h-4 w-4 text-emerald-400" />
                          <div>
                            <span className="text-zinc-200 font-bold">v{mod.version}</span>
                            {mod.is_latest && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/50 text-[10px]">
                                LATEST
                              </span>
                            )}
                            <div className="text-[10px] text-zinc-500 mt-0.5">
                              {(mod.size_bytes / (1024 * 1024)).toFixed(2)} MB •{" "}
                              {new Date(mod.criado_em).toLocaleDateString("pt-PT")}
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => handleDeleteModel(srv.id, mod.id)}
                          className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Criar Servidor */}
      {showServerModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-zinc-100">Adicionar Novo Servidor</h2>
            <form onSubmit={handleCreateServer} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">ID (slug)</label>
                <input
                  type="text"
                  required
                  value={serverId}
                  onChange={(e) => setServerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 font-mono"
                  placeholder="ex: fearless"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Nome Exibido</label>
                <input
                  type="text"
                  required
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                  placeholder="ex: Fearless Roleplay"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowServerModal(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 text-sm text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-sm"
                >
                  Criar Servidor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Upload Modelo */}
      {uploadServerId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-zinc-100">Upload de Modelo (.pt)</h2>
            <p className="text-xs text-zinc-400">
              O ficheiro será encriptado com AES-256 no servidor e carregado em memória no bot do cliente.
            </p>
            <form onSubmit={handleUploadModel} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Versão (semver)</label>
                <input
                  type="text"
                  required
                  value={modelVersion}
                  onChange={(e) => setModelVersion(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono text-zinc-100"
                  placeholder="1.0.0"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Ficheiro PyTorch (.pt)</label>
                <input
                  type="file"
                  accept=".pt"
                  required
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-emerald-400 hover:file:bg-zinc-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadServerId(null)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 text-sm text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-sm"
                >
                  {uploading ? "A encriptar e enviar..." : "Upload"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

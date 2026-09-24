"use client";

import * as React from "react";
import { apiGet, apiPost, apiDelete, apiPatch } from "@/lib/api";
import { copyToClipboard } from "@/lib/utils";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
} from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  KeyRoundIcon,
  PlusIcon,
  RotateCwIcon,
  CopyIcon,
  CheckIcon,
  Trash2Icon,
  RefreshCwIcon,
  ShieldAlertIcon,
  UserIcon,
  LaptopIcon,
  CalendarIcon,
  SearchIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SparklesIcon,
  LockIcon,
  UnlockIcon,
  ActivityIcon,
  ClockIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  UsersIcon,
  LayersIcon,
  SlidersIcon,
  ExternalLinkIcon,
  TimerIcon,
  ShieldXIcon,
} from "lucide-react";
import { toast } from "sonner";

interface Licenca {
  id: string;
  nome_utilizador: string;
  discord_id?: string | null;
  hwid: string | null;
  chave: string;
  chave_tipo: string;
  expira_em: string | null;
  bloqueado?: boolean;
  role?: string;
  criado_em: string;
  status: "ativa" | "expirada" | "vitalicio";
}

interface LicencaStats {
  total: number;
  ativas: number;
  expiradas: number;
  vitalicias: number;
  com_hwid: number;
}

interface LicencaDetail extends Licenca {
  stats: {
    total_sessoes: number;
    sessoes_ativas: number;
    ultima_sessao_em: string | null;
    tempo_total_segundos: number;
  };
}

interface UserSessao {
  id: string;
  inicio_em: string;
  fim_em: string | null;
  hwid: string;
  servidor: string;
  janela_processo?: string;
  duracao_segundos: number;
  estado: "ativa" | "concluida";
}

function formatDuration(totalSeconds?: number | null) {
  if (!totalSeconds || totalSeconds <= 0) return "0 min";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes > 0 ? `${minutes}m` : ""}`;
  }
  return `${minutes} min`;
}

function formatRelativeTime(dateStr?: string | null) {
  if (!dateStr) return "Nunca";
  const date = new Date(dateStr);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return "Agora mesmo";
  if (diffSec < 3600) return `Há ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Há ${Math.floor(diffSec / 3600)} h`;
  return date.toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LicencasPage() {
  const [licencas, setLicencas] = React.useState<Licenca[]>([]);
  const [stats, setStats] = React.useState<LicencaStats>({
    total: 0,
    ativas: 0,
    expiradas: 0,
    vitalicias: 0,
    com_hwid: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  // Filtros
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("todos");

  // Modal de Criação
  const [showCreateModal, setShowCreateModal] = React.useState(false);
  const [nomeUtilizador, setNomeUtilizador] = React.useState("");
  const [tipo, setTipo] = React.useState("vitalicio");
  const [discordId, setDiscordId] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  // Quick Renew Modal (a partir da linha da tabela)
  const [quickRenewLicenca, setQuickRenewLicenca] = React.useState<Licenca | null>(null);
  const [quickRenewTipo, setQuickRenewTipo] = React.useState("um_mes");
  const [quickRenewExtender, setQuickRenewExtender] = React.useState(true);
  const [submittingQuickRenew, setSubmittingQuickRenew] = React.useState(false);

  // Revoke Modal
  const [revokingLicenca, setRevokingLicenca] = React.useState<Licenca | null>(null);
  const [submittingRevoke, setSubmittingRevoke] = React.useState(false);

  // Delete Modal (Eliminação Definitiva)
  const [deletingLicenca, setDeletingLicenca] = React.useState<Licenca | null>(null);
  const [submittingDelete, setSubmittingDelete] = React.useState(false);

  // Reset HWID em linha
  const [resettingId, setResettingId] = React.useState<string | null>(null);

  // ─── SIDE PANEL (Sheet de Detalhes e Edição) ──────────────────────────────────
  const [selectedLicencaId, setSelectedLicencaId] = React.useState<string | null>(null);
  const [licencaDetail, setLicencaDetail] = React.useState<LicencaDetail | null>(null);
  const [userSessions, setUserSessions] = React.useState<UserSessao[]>([]);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const [drawerTab, setDrawerTab] = React.useState<"overview" | "sessoes" | "plano">("overview");

  // Campos de edição no Side Panel
  const [editNome, setEditNome] = React.useState("");
  const [editDiscordId, setEditDiscordId] = React.useState("");
  const [editHwid, setEditHwid] = React.useState("");
  const [editBloqueado, setEditBloqueado] = React.useState(false);
  const [editRole, setEditRole] = React.useState("cliente");
  const [savingParams, setSavingParams] = React.useState(false);

  // Modal de Incidentes de Segurança / HWID
  const [showIncidentesModal, setShowIncidentesModal] = React.useState(false);
  const [incidentes, setIncidentes] = React.useState<any[]>([]);
  const [loadingIncidentes, setLoadingIncidentes] = React.useState(false);

  const [panelRenewTipo, setPanelRenewTipo] = React.useState("um_mes");
  const [panelRenewExtender, setPanelRenewExtender] = React.useState(true);
  const [panelCustomDate, setPanelCustomDate] = React.useState("");
  const [submittingPanelRenew, setSubmittingPanelRenew] = React.useState(false);
  const [regeneratingKey, setRegeneratingKey] = React.useState(false);

  // Carregar dados gerais
  const loadLicencas = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const [resList, resStats] = await Promise.all([
        apiGet("/admin/licencas?limit=200"),
        apiGet("/admin/licencas/stats").catch(() => null),
      ]);
      setLicencas(resList.rows || []);
      if (resStats) {
        setStats(resStats);
      } else {
        // Fallback calculation se stats endpoint não responder
        const rows: Licenca[] = resList.rows || [];
        setStats({
          total: rows.length,
          ativas: rows.filter((r) => r.status === "ativa" || r.status === "vitalicio").length,
          expiradas: rows.filter((r) => r.status === "expirada").length,
          vitalicias: rows.filter((r) => r.chave_tipo === "vitalicio").length,
          com_hwid: rows.filter((r) => !!r.hwid).length,
        });
      }
      if (showToast) toast.success("Dados de licenças atualizados!");
    } catch (err: any) {
      toast.error(err.message || "Falha ao carregar licenças");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadLicencas();
  }, [loadLicencas]);

  // Carregar detalhe quando abre o Side Panel
  const loadDetail = React.useCallback(async (id: string) => {
    try {
      setLoadingDetail(true);
      const [detail, sessions] = await Promise.all([
        apiGet(`/admin/licencas/${id}`),
        apiGet(`/admin/licencas/${id}/sessoes`).catch(() => []),
      ]);
      setLicencaDetail(detail);
      setUserSessions(sessions || []);
      setEditNome(detail.nome_utilizador || "");
      setEditDiscordId(detail.discord_id || "");
      setEditHwid(detail.hwid || "");
      setEditBloqueado(Boolean(detail.bloqueado));
      setEditRole(detail.role || "cliente");
      setPanelRenewTipo(detail.chave_tipo === "vitalicio" ? "um_mes" : detail.chave_tipo || "um_mes");
    } catch (err: any) {
      toast.error(err.message || "Erro ao carregar detalhes da licença");
      setSelectedLicencaId(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  React.useEffect(() => {
    if (selectedLicencaId) {
      loadDetail(selectedLicencaId);
    } else {
      setLicencaDetail(null);
      setUserSessions([]);
    }
  }, [selectedLicencaId, loadDetail]);

  // Criar Licença
  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!nomeUtilizador.trim()) {
      toast.error("O nome de utilizador é obrigatório");
      return;
    }

    try {
      setCreating(true);
      const res = await apiPost("/admin/licencas", {
        nome_utilizador: nomeUtilizador.trim(),
        tipo,
        discord_id: discordId.trim() || undefined,
      });

      if (res.discord_id && res.dm_enviada) {
        toast.success("Licença criada e enviada por DM no Discord!", {
          description: `Chave: ${res.chave}`,
        });
      } else if (res.discord_id && !res.dm_enviada) {
        toast.warning("Licença criada! Não foi possível enviar DM no Discord.", {
          description: `Chave: ${res.chave}. Motivo: ${res.dm_erro || "DMs bloqueadas ou utilizador ausente do servidor."}`,
        });
      } else {
        toast.success("Licença criada com sucesso!", {
          description: `Chave: ${res.chave}`,
        });
      }

      setShowCreateModal(false);
      setNomeUtilizador("");
      setDiscordId("");
      setTipo("vitalicio");
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao criar licença");
    } finally {
      setCreating(false);
    }
  }

  // Guardar Todos os Parâmetros do Utilizador
  async function handleSaveUserParams() {
    if (!licencaDetail) return;
    if (!editNome.trim()) {
      toast.error("O nome de utilizador é obrigatório");
      return;
    }
    try {
      setSavingParams(true);
      const updated = await apiPatch(`/admin/licencas/${licencaDetail.id}`, {
        nome_utilizador: editNome.trim(),
        discord_id: editDiscordId.trim() || null,
        hwid: editHwid.trim() || null,
        bloqueado: editBloqueado,
        role: editRole,
      });
      setLicencaDetail((prev) => (prev ? { ...prev, ...updated } : null));
      toast.success("Parâmetros do utilizador guardados com sucesso!");
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar parâmetros");
    } finally {
      setSavingParams(false);
    }
  }

  // Abrir Modal de Incidentes de Segurança / HWID
  async function handleOpenIncidentes() {
    try {
      setLoadingIncidentes(true);
      setShowIncidentesModal(true);
      const res = await apiGet("/admin/seguranca/incidentes?limit=100");
      setIncidentes(res.rows || []);
    } catch (err: any) {
      toast.error(err.message || "Erro ao carregar incidentes de segurança");
    } finally {
      setLoadingIncidentes(false);
    }
  }

  // Reset HWID
  async function handleResetHwid(id: string, isFromDetail = false) {
    try {
      if (isFromDetail) setResettingId("detail");
      else setResettingId(id);

      await apiPatch(`/admin/licencas/${id}/reset-hwid`);
      toast.success("HWID libertado com sucesso! O utilizador pode vincular um novo PC.");

      if (isFromDetail) {
        setLicencaDetail((prev) => (prev ? { ...prev, hwid: null } : null));
      }
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao resetar HWID");
    } finally {
      setResettingId(null);
    }
  }

  // Regenerar Chave Criptográfica
  async function handleRegenerateKey() {
    if (!licencaDetail) return;
    const confirm = window.confirm(
      "Tens a certeza que desejas regenerar a chave? A chave atual deixará de funcionar imediatamente, o HWID será desvinculado e o utilizador terá de inserir a nova chave.",
    );
    if (!confirm) return;

    try {
      setRegeneratingKey(true);
      const res = await apiPost(`/admin/licencas/${licencaDetail.id}/regenerar-chave`);
      setLicencaDetail((prev) => (prev ? { ...prev, chave: res.chave, hwid: null } : null));

      if (res.dm_enviada) {
        toast.success("Nova chave gerada e enviada por DM no Discord!", {
          description: `Chave: ${res.chave}`,
        });
      } else if (licencaDetail.discord_id && !res.dm_enviada) {
        toast.warning("Nova chave gerada, mas o bot não conseguiu enviar DM.", {
          description: `Chave: ${res.chave}. Motivo: ${res.dm_erro || "DMs bloqueadas ou utilizador ausente do servidor."}`,
        });
      } else {
        toast.success("Nova chave de acesso gerada com sucesso!", {
          description: `Chave: ${res.chave}`,
        });
      }

      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao regenerar chave");
    } finally {
      setRegeneratingKey(false);
    }
  }

  // Renovar Licença (Side Panel)
  async function handlePanelRenewSubmit() {
    if (!licencaDetail) return;
    try {
      setSubmittingPanelRenew(true);
      const payload: any = {
        tipo: panelRenewTipo,
        extender: panelRenewExtender,
      };
      if (panelRenewTipo === "custom") {
        if (!panelCustomDate) {
          toast.error("Por favor, seleciona uma data de expiração");
          setSubmittingPanelRenew(false);
          return;
        }
        payload.expira_em = new Date(panelCustomDate).toISOString();
      }

      const res = await apiPatch(`/admin/licencas/${licencaDetail.id}/renovar`, payload);
      toast.success("Licença renovada com sucesso!", {
        description: res.expira_em
          ? `Nova validade: ${new Date(res.expira_em).toLocaleDateString("pt-PT")}`
          : "Plano vitalício ativado.",
      });

      await loadDetail(licencaDetail.id);
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao renovar licença");
    } finally {
      setSubmittingPanelRenew(false);
    }
  }

  // Renovar Licença (Modal Rápido da Tabela)
  async function handleQuickRenewSubmit() {
    if (!quickRenewLicenca) return;
    try {
      setSubmittingQuickRenew(true);
      await apiPatch(`/admin/licencas/${quickRenewLicenca.id}/renovar`, {
        tipo: quickRenewTipo,
        extender: quickRenewExtender,
      });
      toast.success("Licença renovada com sucesso!");
      setQuickRenewLicenca(null);
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao renovar licença");
    } finally {
      setSubmittingQuickRenew(false);
    }
  }

  // Revogar Licença (Expulsa o utilizador imediatamente e anula HWID/validade, mantendo histórico)
  async function handleRevokeSubmit() {
    if (!revokingLicenca) return;
    try {
      setSubmittingRevoke(true);
      await apiPost(`/admin/licencas/${revokingLicenca.id}/revogar`);
      toast.success("Licença revogada com sucesso!", {
        description: "O HWID foi libertado e o utilizador foi expulso de qualquer sessão ativa.",
      });
      setRevokingLicenca(null);
      if (selectedLicencaId === revokingLicenca.id) {
        setSelectedLicencaId(null);
      }
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao revogar licença");
    } finally {
      setSubmittingRevoke(false);
    }
  }

  // Apagar Licença Definitivamente (Remove utilizador e liberta Discord ID)
  async function handleDeleteSubmit() {
    if (!deletingLicenca) return;
    try {
      setSubmittingDelete(true);
      await apiDelete(`/admin/licencas/${deletingLicenca.id}`);
      toast.success("Licença apagada com sucesso!", {
        description: "O utilizador foi removido da base de dados e o Discord ID ficou livre para novas licenças.",
      });
      setDeletingLicenca(null);
      if (selectedLicencaId === deletingLicenca.id) {
        setSelectedLicencaId(null);
      }
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao apagar licença");
    } finally {
      setSubmittingDelete(false);
    }
  }

  // Copiar Chave
  async function handleCopyKey(chave: string, e?: React.MouseEvent) {
    if (e) e.stopPropagation();
    const success = await copyToClipboard(chave);
    if (success) {
      setCopiedKey(chave);
      toast.success("Chave copiada para a área de transferência!");
      setTimeout(() => setCopiedKey(null), 2500);
    } else {
      toast.error("Não foi possível copiar automaticamente.");
    }
  }

  // Dataset filtrado
  const filteredData = React.useMemo(() => {
    return licencas.filter((item) => {
      // Filtro de Status / Plano
      if (statusFilter === "ativas") {
        if (item.status === "expirada") return false;
      } else if (statusFilter === "expiradas") {
        if (item.status !== "expirada") return false;
      } else if (statusFilter === "vitalicio") {
        if (item.chave_tipo !== "vitalicio") return false;
      } else if (statusFilter === "um_mes") {
        if (item.chave_tipo !== "um_mes") return false;
      } else if (statusFilter === "uma_semana") {
        if (item.chave_tipo !== "uma_semana") return false;
      }

      // Pesquisa Global
      if (!globalFilter) return true;
      const q = globalFilter.toLowerCase();
      return (
        item.nome_utilizador?.toLowerCase().includes(q) ||
        item.chave?.toLowerCase().includes(q) ||
        item.id?.toLowerCase().includes(q) ||
        (item.hwid && item.hwid.toLowerCase().includes(q))
      );
    });
  }, [licencas, globalFilter, statusFilter]);

  // Colunas TanStack Table
  const columns = React.useMemo<ColumnDef<Licenca>[]>(
    () => [
      {
        accessorKey: "nome_utilizador",
        header: "Utilizador / ID",
        cell: ({ row }) => {
          const lic = row.original;
          return (
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold text-xs ring-1 ring-primary/20">
                {lic.nome_utilizador.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                  <span className="truncate">{lic.nome_utilizador}</span>
                </div>
                <div className="text-[11px] text-muted-foreground font-mono truncate">
                  {lic.id}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "chave",
        header: "Chave de Acesso",
        cell: ({ row }) => {
          const key = row.original.chave;
          const isCopied = copiedKey === key;
          return (
            <div
              className="flex items-center gap-2 font-mono text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="rounded-md border bg-muted/40 px-2 py-1 text-foreground select-all">
                {key.slice(0, 8)}••••••••{key.slice(-4)}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                onPress={() => handleCopyKey(key)}
                className="text-muted-foreground hover:text-foreground rounded-md"
                aria-label="Copiar Chave"
              >
                {isCopied ? (
                  <CheckIcon className="size-3.5 text-emerald-500" />
                ) : (
                  <CopyIcon className="size-3.5" />
                )}
              </Button>
            </div>
          );
        },
      },
      {
        accessorKey: "hwid",
        header: "Vínculo HWID",
        cell: ({ row }) => {
          const hwid = row.original.hwid;
          const id = row.original.id;
          const isResetting = resettingId === id;

          return hwid ? (
            <div
              className="flex items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <Badge
                variant="outline"
                className="font-mono text-[11px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 gap-1"
              >
                <LockIcon className="size-2.5" />
                {hwid.slice(0, 8)}...
              </Badge>
              <Button
                variant="outline"
                size="xs"
                isDisabled={isResetting}
                onPress={() => handleResetHwid(id)}
                className="text-[10px] text-amber-600 hover:text-amber-700 border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 dark:text-amber-400"
              >
                {isResetting ? "A libertar..." : "Reset"}
              </Button>
            </div>
          ) : (
            <Badge
              variant="outline"
              className="font-mono text-[11px] text-muted-foreground gap-1 border-dashed"
            >
              <UnlockIcon className="size-2.5" />
              Livre
            </Badge>
          );
        },
      },
      {
        accessorKey: "chave_tipo",
        header: "Plano",
        cell: ({ row }) => {
          const tipo = row.original.chave_tipo;
          if (tipo === "vitalicio") {
            return (
              <Badge
                variant="outline"
                className="gap-1 border-purple-500/30 text-purple-600 bg-purple-500/10 dark:text-purple-400 font-medium text-xs"
              >
                <SparklesIcon className="size-3" />
                Vitalício
              </Badge>
            );
          }
          if (tipo === "um_mes") {
            return (
              <Badge
                variant="outline"
                className="gap-1 border-blue-500/30 text-blue-600 bg-blue-500/10 dark:text-blue-400 font-medium text-xs"
              >
                <CalendarIcon className="size-3" />1 Mês
              </Badge>
            );
          }
          return (
            <Badge variant="secondary" className="gap-1 font-medium text-xs">
              1 Semana
            </Badge>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Estado",
        cell: ({ row }) => {
          const lic = row.original;
          if (lic.chave_tipo === "vitalicio") {
            return (
              <Badge
                variant="outline"
                className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 text-xs font-semibold"
              >
                <CheckCircle2Icon className="size-3" />
                Ativa
              </Badge>
            );
          }

          const isExpired = lic.expira_em && new Date(lic.expira_em).getTime() <= Date.now();
          if (isExpired) {
            return (
              <Badge
                variant="destructive"
                className="gap-1 text-xs font-semibold"
              >
                <AlertTriangleIcon className="size-3" />
                Expirada
              </Badge>
            );
          }

          return (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 text-xs font-semibold"
            >
              <CheckCircle2Icon className="size-3" />
              Ativa
            </Badge>
          );
        },
      },
      {
        accessorKey: "expira_em",
        header: "Validade",
        cell: ({ row }) => {
          const exp = row.original.expira_em;
          if (!exp) {
            return (
              <span className="font-mono text-xs text-muted-foreground">
                Sem Expiração
              </span>
            );
          }
          const expDate = new Date(exp);
          const isExpired = expDate.getTime() <= Date.now();

          return (
            <div className="flex flex-col text-xs font-mono">
              <span
                className={
                  isExpired
                    ? "text-destructive font-semibold line-through"
                    : "text-foreground font-medium"
                }
              >
                {expDate.toLocaleDateString("pt-PT")}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {isExpired ? "Expirou" : "Expira em breve"}
              </span>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <div className="text-right">Ações</div>,
        cell: ({ row }) => {
          const lic = row.original;
          return (
            <div
              className="flex items-center justify-end gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <Button
                variant="outline"
                size="xs"
                onPress={() => setSelectedLicencaId(lic.id)}
                className="gap-1 text-xs hover:border-primary/50"
                title="Ver Overview e Editar Parâmetros"
              >
                <SlidersIcon className="size-3 text-primary" />
                Detalhes
              </Button>
              <Button
                variant="outline"
                size="xs"
                onPress={() => {
                  setQuickRenewLicenca(lic);
                  setQuickRenewTipo("um_mes");
                  setQuickRenewExtender(true);
                }}
                className="gap-1 text-xs"
                title="Renovar Licença"
              >
                <RefreshCwIcon className="size-3 text-primary" />
                Renovar
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                onPress={() => setRevokingLicenca(lic)}
                className="text-muted-foreground hover:text-amber-500 rounded-md"
                title="Revogar Licença (Expulsa utilizador mantendo registo)"
              >
                <ShieldXIcon className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                onPress={() => setDeletingLicenca(lic)}
                className="text-muted-foreground hover:text-destructive rounded-md"
                title="Apagar Licença Definitivamente (Remove da base de dados e liberta Discord ID)"
              >
                <Trash2Icon className="size-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    [copiedKey, resettingId],
  );

  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Top Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl flex items-center gap-2.5">
            <KeyRoundIcon className="size-6 text-primary" />
            Licenças & Utilizadores
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Gestão de chaves criptográficas, parâmetros dos utilizadores, validades e controlo de acesso bulletproof.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadLicencas(true)}
            className="gap-1.5 text-xs"
          >
            <RotateCwIcon className="size-3.5" />
            Atualizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={handleOpenIncidentes}
            className="gap-1.5 text-xs text-amber-600 border-amber-500/30 hover:bg-amber-500/10"
          >
            <ShieldAlertIcon className="size-3.5" />
            Incidentes HWID
          </Button>
          <Button
            size="sm"
            onPress={() => setShowCreateModal(true)}
            className="gap-1.5 text-xs font-semibold shadow-xs"
          >
            <PlusIcon className="size-4" />
            Nova Licença
          </Button>
        </div>
      </div>

      {/* Metric Overview Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Total de Licenças</span>
            <UsersIcon className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
            {stats.total}
          </div>
          <span className="text-[11px] text-muted-foreground">Utilizadores registados</span>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Licenças Ativas</span>
            <CheckCircle2Icon className="size-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {stats.ativas}
          </div>
          <span className="text-[11px] text-muted-foreground">Com acesso garantido</span>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Licenças Expiradas</span>
            <AlertTriangleIcon className="size-4 text-destructive" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-destructive">
            {stats.expiradas}
          </div>
          <span className="text-[11px] text-muted-foreground">Acesso bloqueado</span>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Vitalícias</span>
            <SparklesIcon className="size-4 text-purple-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-purple-600 dark:text-purple-400">
            {stats.vitalicias}
          </div>
          <span className="text-[11px] text-muted-foreground">Sem data de expiração</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 min-w-[240px] max-w-md">
          <div className="relative w-full">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Pesquisar por utilizador, chave, ID ou HWID..."
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
        </div>

        {/* Status Filter Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "todos", label: "Todos" },
            { key: "ativas", label: "Ativas" },
            { key: "expiradas", label: "Expiradas" },
            { key: "vitalicio", label: "Vitalício" },
            { key: "um_mes", label: "1 Mês" },
            { key: "uma_semana", label: "1 Semana" },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setStatusFilter(item.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                statusFilter === item.key
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* TanStack Table Card */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-xs backdrop-blur-xs">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading && filteredData.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground text-xs"
                >
                  A carregar dados de licenças...
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={() => setSelectedLicencaId(row.original.id)}
                  className="cursor-pointer hover:bg-muted/40 transition-colors"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground text-xs"
                >
                  Nenhuma licença encontrada com os filtros selecionados.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div>
          Mostrando <strong>{filteredData.length}</strong> de{" "}
          <strong>{licencas.length}</strong> licença(s). Clica em qualquer linha para abrir a visão completa.
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => table.previousPage()}
            isDisabled={!table.getCanPreviousPage()}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="font-mono text-xs">
            Página {table.getState().pagination.pageIndex + 1} de{" "}
            {Math.max(1, table.getPageCount())}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => table.nextPage()}
            isDisabled={!table.getCanNextPage()}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════════
          SIDE PANEL (Sheet): Detalhe Completo, Estatísticas e Edição
          ══════════════════════════════════════════════════════════════════════════ */}
      <Sheet
        isOpen={!!selectedLicencaId}
        onOpenChange={(open) => !open && setSelectedLicencaId(null)}
        side="right"
        className="data-[side=right]:sm:max-w-xl w-full flex flex-col p-0 overflow-hidden"
      >
        <div className="flex flex-col h-full overflow-hidden bg-background">
          {/* Header do Drawer */}
          <SheetHeader className="border-b p-5 shrink-0 bg-muted/20">
            {loadingDetail || !licencaDetail ? (
              <div className="flex items-center gap-3 py-2">
                <div className="size-10 rounded-2xl bg-muted animate-pulse" />
                <div className="space-y-1">
                  <div className="h-4 w-32 bg-muted animate-pulse rounded" />
                  <div className="h-3 w-20 bg-muted animate-pulse rounded" />
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary font-bold text-sm ring-2 ring-primary/20 shadow-xs">
                    {licencaDetail.nome_utilizador.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <SheetTitle className="text-lg font-bold text-foreground">
                      {licencaDetail.nome_utilizador}
                    </SheetTitle>
                    <SheetDescription className="text-xs font-mono text-muted-foreground flex items-center gap-2 mt-0.5">
                      <span>ID: {licencaDetail.id}</span>
                      <span className="size-1 rounded-full bg-border" />
                      <span>Criado: {new Date(licencaDetail.criado_em).toLocaleDateString("pt-PT")}</span>
                    </SheetDescription>
                  </div>
                </div>

                <div>
                  {licencaDetail.chave_tipo === "vitalicio" ? (
                    <Badge
                      variant="outline"
                      className="border-purple-500/30 text-purple-600 bg-purple-500/10 dark:text-purple-400 gap-1 font-semibold text-xs"
                    >
                      <SparklesIcon className="size-3" />
                      Vitalício
                    </Badge>
                  ) : licencaDetail.status === "expirada" ? (
                    <Badge variant="destructive" className="gap-1 font-semibold text-xs">
                      <AlertTriangleIcon className="size-3" />
                      Expirada
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 gap-1 font-semibold text-xs"
                    >
                      <CheckCircle2Icon className="size-3" />
                      Ativa
                    </Badge>
                  )}
                </div>
              </div>
            )}

            {/* Abas do Painel */}
            <div className="flex items-center gap-2 mt-4 pt-1">
              <button
                onClick={() => setDrawerTab("overview")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  drawerTab === "overview"
                    ? "bg-background text-foreground shadow-xs border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Geral & Parâmetros
              </button>
              <button
                onClick={() => setDrawerTab("plano")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  drawerTab === "plano"
                    ? "bg-background text-foreground shadow-xs border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Validade & Renovação
              </button>
              <button
                onClick={() => setDrawerTab("sessoes")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  drawerTab === "sessoes"
                    ? "bg-background text-foreground shadow-xs border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sessões ({userSessions.length})
              </button>
            </div>
          </SheetHeader>

          {/* Conteúdo com Scroll */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {loadingDetail || !licencaDetail ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground text-xs">
                <RotateCwIcon className="size-5 animate-spin text-primary" />
                <span>A carregar detalhes da licença...</span>
              </div>
            ) : drawerTab === "overview" ? (
              <>
                {/* 1. Métricas de Utilização */}
                <div className="space-y-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Estatísticas de Utilização
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border bg-card p-3 shadow-2xs">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[11px]">Total de Sessões</span>
                        <ActivityIcon className="size-3.5 text-primary" />
                      </div>
                      <div className="text-xl font-bold text-foreground mt-1">
                        {licencaDetail.stats?.total_sessoes ?? 0}
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-3 shadow-2xs">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[11px]">Sessões Ativas</span>
                        <div
                          className={`size-2 rounded-full ${
                            (licencaDetail.stats?.sessoes_ativas ?? 0) > 0
                              ? "bg-emerald-500 animate-pulse"
                              : "bg-muted-foreground/30"
                          }`}
                        />
                      </div>
                      <div className="text-xl font-bold text-foreground mt-1">
                        {licencaDetail.stats?.sessoes_ativas ?? 0 > 0 ? "1 Ativa" : "Nenhuma"}
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-3 shadow-2xs">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[11px]">Tempo Automatizado</span>
                        <TimerIcon className="size-3.5 text-blue-500" />
                      </div>
                      <div className="text-xl font-bold text-foreground mt-1">
                        {formatDuration(licencaDetail.stats?.tempo_total_segundos)}
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-3 shadow-2xs">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[11px]">Último Acesso</span>
                        <ClockIcon className="size-3.5 text-amber-500" />
                      </div>
                      <div className="text-xs font-semibold text-foreground mt-2 truncate">
                        {formatRelativeTime(licencaDetail.stats?.ultima_sessao_em)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Parâmetros do Utilizador (Edição de Todas as Colunas) */}
                <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-2xs">
                  <div className="flex items-center justify-between pb-1 border-b border-border/50">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <UserIcon className="size-3.5 text-primary" />
                      Parâmetros do Utilizador
                    </span>
                    <Badge variant={editBloqueado ? "destructive" : "outline"} className="text-[10px]">
                      {editBloqueado ? "Conta Suspensa" : "Conta Ativa"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Nome de Utilizador
                      </label>
                      <Input
                        value={editNome}
                        onChange={(e) => setEditNome(e.target.value)}
                        placeholder="Nome do cliente"
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Discord ID (Para DMs e alertas)
                      </label>
                      <Input
                        value={editDiscordId}
                        onChange={(e) => setEditDiscordId(e.target.value)}
                        placeholder="ex: 382910293847582910"
                        className="text-xs font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Tipo de Conta (Role)
                      </label>
                      <select
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value)}
                        className="w-full rounded-xl border bg-input/50 px-3 py-1.5 text-xs text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                      >
                        <option value="cliente">Cliente (Utilizador Normal)</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Estado da Licença
                      </label>
                      <select
                        value={editBloqueado ? "bloqueado" : "ativo"}
                        onChange={(e) => setEditBloqueado(e.target.value === "bloqueado")}
                        className="w-full rounded-xl border bg-input/50 px-3 py-1.5 text-xs text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                      >
                        <option value="ativo">Ativo (Acesso Permitido)</option>
                        <option value="bloqueado">Suspenso / Bloqueado</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1 pt-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Vínculo HWID (Identificador de Máquina)
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={editHwid}
                        onChange={(e) => setEditHwid(e.target.value)}
                        placeholder="Nenhum computador vinculado (Livre)"
                        className="text-xs font-mono flex-1"
                      />
                      {editHwid && (
                        <Button
                          variant="outline"
                          size="xs"
                          type="button"
                          onPress={() => setEditHwid("")}
                          className="text-xs text-amber-600 border-amber-500/30 shrink-0"
                        >
                          Limpar
                        </Button>
                      )}
                    </div>
                  </div>

                  <Button
                    size="sm"
                    isDisabled={savingParams || !editNome.trim()}
                    onPress={handleSaveUserParams}
                    className="w-full text-xs font-semibold mt-2"
                  >
                    {savingParams ? "A guardar parâmetros..." : "Guardar Parâmetros do Utilizador"}
                  </Button>
                </div>

                {/* 3. Chave de Acesso Criptográfica */}
                <div className="space-y-3 rounded-2xl border bg-card p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <KeyRoundIcon className="size-3.5 text-primary" />
                      Chave Criptográfica de Acesso
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-muted/50 border font-mono text-xs select-all break-all">
                      <span className="flex-1 text-foreground">{licencaDetail.chave}</span>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onPress={() => handleCopyKey(licencaDetail.chave)}
                        className="shrink-0"
                      >
                        {copiedKey === licencaDetail.chave ? (
                          <CheckIcon className="size-4 text-emerald-500" />
                        ) : (
                          <CopyIcon className="size-4" />
                        )}
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      O utilizador autentica-se na app desktop através desta chave secreta.
                    </p>
                    <Button
                      variant="outline"
                      size="xs"
                      isDisabled={regeneratingKey}
                      onPress={handleRegenerateKey}
                      className="text-xs text-amber-600 hover:text-amber-700 border-amber-500/30 gap-1.5"
                    >
                      <RefreshCwIcon className={`size-3 ${regeneratingKey ? "animate-spin" : ""}`} />
                      Regenerar Nova Chave
                    </Button>
                  </div>
                </div>

                {/* 4. Vínculo de Hardware (HWID) */}
                <div className="space-y-3 rounded-2xl border bg-card p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <LaptopIcon className="size-3.5 text-primary" />
                      Vínculo HWID (Computador)
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-muted/30 border">
                    {licencaDetail.hwid ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                          <LockIcon className="size-3" />
                          <span>{licencaDetail.hwid}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Licença vinculada a este PC específico.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
                          <UnlockIcon className="size-3" />
                          <span>Livre para vincular</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          O próximo computador em que o utilizador entrar será vinculado.
                        </p>
                      </div>
                    )}

                    {licencaDetail.hwid && (
                      <Button
                        variant="outline"
                        size="xs"
                        isDisabled={resettingId === "detail"}
                        onPress={() => handleResetHwid(licencaDetail.id, true)}
                        className="text-xs text-amber-600 border-amber-500/30 font-semibold shrink-0"
                      >
                        {resettingId === "detail" ? "A libertar..." : "Libertar HWID"}
                      </Button>
                    )}
                  </div>
                </div>

                {/* 5. Zona de Perigo: Ações Críticas */}
                <div className="space-y-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
                  <div className="flex items-center gap-2 text-destructive font-bold text-xs">
                    <ShieldAlertIcon className="size-4" />
                    Zona de Perigo: Ações Críticas
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      <strong>Revogar:</strong> Anula a validade da licença, limpa o HWID e expulsa o utilizador de qualquer sessão ativa, mantendo o histórico de sessões.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => setRevokingLicenca(licencaDetail)}
                      className="w-full gap-2 text-xs font-semibold text-amber-500 hover:text-amber-600 border-amber-500/30 hover:bg-amber-500/10 shadow-xs"
                    >
                      <ShieldXIcon className="size-3.5" />
                      Revogar Licença & Expulsar
                    </Button>
                  </div>

                  <div className="pt-2 border-t border-destructive/20 space-y-2">
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      <strong>Apagar Definitivamente:</strong> Remove o utilizador permanentemente da base de dados e <strong>liberta o Discord ID</strong> para nova licença.
                    </p>
                    <Button
                      variant="destructive"
                      size="sm"
                      onPress={() => setDeletingLicenca(licencaDetail)}
                      className="w-full gap-2 text-xs font-semibold shadow-xs"
                    >
                      <Trash2Icon className="size-3.5" />
                      Apagar Licença Definitivamente
                    </Button>
                  </div>
                </div>
              </>
            ) : drawerTab === "plano" ? (
              /* Aba: Validade & Renovação */
              <div className="space-y-5">
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                  <span className="text-xs font-bold text-foreground">Estado Atual do Plano</span>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded-xl bg-muted/40 border space-y-1">
                      <span className="text-[11px] text-muted-foreground">Tipo de Plano</span>
                      <div className="font-semibold text-sm capitalize">
                        {licencaDetail.chave_tipo.replace("_", " ")}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-muted/40 border space-y-1">
                      <span className="text-[11px] text-muted-foreground">Data de Expiração</span>
                      <div className="font-semibold text-sm font-mono">
                        {licencaDetail.expira_em
                          ? new Date(licencaDetail.expira_em).toLocaleDateString("pt-PT")
                          : "Sem Expiração"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border bg-card p-4 space-y-4">
                  <div>
                    <span className="text-xs font-bold text-foreground">Renovação de Acesso</span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Escolhe o período de renovação pretendido para este utilizador.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: "um_mes", label: "+1 Mês (30 dias)" },
                      { key: "uma_semana", label: "+1 Semana (7 dias)" },
                      { key: "vitalicio", label: "Vitalício (Sem limite)" },
                      { key: "custom", label: "Data Personalizada" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        onClick={() => setPanelRenewTipo(opt.key)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          panelRenewTipo === opt.key
                            ? "border-primary bg-primary/10 text-primary font-semibold ring-1 ring-primary/20"
                            : "bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                        }`}
                      >
                        <div className="text-xs">{opt.label}</div>
                      </button>
                    ))}
                  </div>

                  {panelRenewTipo === "custom" && (
                    <div className="space-y-1.5 pt-2">
                      <label className="text-xs font-medium text-foreground">
                        Selecionar Data de Expiração
                      </label>
                      <Input
                        type="date"
                        value={panelCustomDate}
                        onChange={(e) => setPanelCustomDate(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                  )}

                  {panelRenewTipo !== "vitalicio" && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="extenderCheckbox"
                        checked={panelRenewExtender}
                        onChange={(e) => setPanelRenewExtender(e.target.checked)}
                        className="size-4 rounded border-border text-primary focus:ring-primary"
                      />
                      <label htmlFor="extenderCheckbox" className="text-xs text-muted-foreground cursor-pointer select-none">
                        Extender a partir da data de validade atual (se ainda não tiver expirado)
                      </label>
                    </div>
                  )}

                  <Button
                    className="w-full gap-2 font-semibold text-xs mt-2"
                    isDisabled={submittingPanelRenew}
                    onPress={handlePanelRenewSubmit}
                  >
                    <RefreshCwIcon className={`size-3.5 ${submittingPanelRenew ? "animate-spin" : ""}`} />
                    {submittingPanelRenew ? "A processar renovação..." : "Confirmar Renovação de Acesso"}
                  </Button>
                </div>
              </div>
            ) : (
              /* Aba: Sessões Recentes */
              <div className="space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Histórico de Sessões do Utilizador
                </span>

                {userSessions.length === 0 ? (
                  <div className="rounded-2xl border border-dashed p-8 text-center text-xs text-muted-foreground">
                    Nenhuma sessão registada por este utilizador até ao momento.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {userSessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="p-3.5 rounded-xl border bg-card hover:bg-muted/30 transition-colors flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground truncate">
                              {sess.servidor || "Servidor Padrão"}
                            </span>
                            {sess.estado === "ativa" ? (
                              <Badge variant="outline" className="border-emerald-500/30 text-emerald-500 bg-emerald-500/10 text-[10px]">
                                Ativa
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">
                                Concluída
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            Iniciada: {new Date(sess.inicio_em).toLocaleString("pt-PT")}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono font-medium text-foreground">
                            {formatDuration(sess.duracao_segundos)}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {sess.janela_processo && sess.janela_processo !== "Desconhecida"
                              ? sess.janela_processo
                              : "FiveM"}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </Sheet>

      {/* Modal: Criar Nova Licença */}
      <Dialog isOpen={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogHeader>
          <DialogTitle>Criar Nova Licença</DialogTitle>
          <DialogDescription>
            Gere uma chave criptográfica segura para um novo utilizador aceder ao bot VaiVarrer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Nome do Utilizador <span className="text-destructive">*</span>
            </label>
            <Input
              required
              placeholder="ex: Carlos Silva"
              value={nomeUtilizador}
              onChange={(e) => setNomeUtilizador(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Plano de Acesso
            </label>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              className="w-full rounded-2xl border bg-input/50 px-3 py-2 text-xs text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/30"
            >
              <option value="vitalicio">Vitalício (Sem Expiração)</option>
              <option value="um_mes">1 Mês (30 Dias)</option>
              <option value="uma_semana">1 Semana (7 Dias)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Discord ID (Opcional)
            </label>
            <Input
              placeholder="ex: 382910293847582910"
              value={discordId}
              onChange={(e) => setDiscordId(e.target.value)}
              className="font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Se fornecido, permite vincular diretamente ao bot de Discord.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setShowCreateModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={creating || !nomeUtilizador.trim()}
              className="font-semibold"
            >
              {creating ? "A gerar chave..." : "Criar Licença"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Modal: Quick Renew */}
      <Dialog
        isOpen={!!quickRenewLicenca}
        onOpenChange={(open) => !open && setQuickRenewLicenca(null)}
      >
        <DialogHeader>
          <DialogTitle>Renovar Licença</DialogTitle>
          <DialogDescription>
            Renovação rápida para o utilizador <strong>{quickRenewLicenca?.nome_utilizador}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Período de Renovação
            </label>
            <select
              value={quickRenewTipo}
              onChange={(e) => setQuickRenewTipo(e.target.value)}
              className="w-full rounded-2xl border bg-input/50 px-3 py-2 text-xs text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/30"
            >
              <option value="um_mes">+ 1 Mês (30 Dias)</option>
              <option value="uma_semana">+ 1 Semana (7 Dias)</option>
              <option value="vitalicio">Converter para Vitalício</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="quickExtender"
              checked={quickRenewExtender}
              onChange={(e) => setQuickRenewExtender(e.target.checked)}
              className="size-4 rounded border-border text-primary focus:ring-primary"
            />
            <label htmlFor="quickExtender" className="text-xs text-muted-foreground cursor-pointer select-none">
              Extender a partir da data de expiração restante
            </label>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onPress={() => setQuickRenewLicenca(null)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              isDisabled={submittingQuickRenew}
              onPress={handleQuickRenewSubmit}
              className="font-semibold"
            >
              {submittingQuickRenew ? "A renovar..." : "Confirmar Renovação"}
            </Button>
          </DialogFooter>
        </div>
      </Dialog>

      {/* Modal: Confirmar Revogação */}
      <Dialog
        isOpen={!!revokingLicenca}
        onOpenChange={(open) => !open && setRevokingLicenca(null)}
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <ShieldAlertIcon className="size-5" />
            Revogar Licença & Expulsar
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            Tens a certeza que desejas revogar a licença de <strong>{revokingLicenca?.nome_utilizador}</strong>?
            O utilizador perderá o acesso imediato, o HWID será desvinculado, e caso esteja em execução, será expulso da aplicação.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setRevokingLicenca(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={submittingRevoke}
            onPress={handleRevokeSubmit}
            className="font-semibold"
          >
            {submittingRevoke ? "A revogar..." : "Sim, Revogar Agora"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Modal: Confirmar Eliminação Definitiva (Apagar Licença) */}
      <Dialog
        isOpen={!!deletingLicenca}
        onOpenChange={(open) => !open && setDeletingLicenca(null)}
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Trash2Icon className="size-5" />
            Apagar Licença Definitivamente
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            Tens a certeza absoluta que desejas <strong>apagar permanentemente</strong> a licença de <strong>{deletingLicenca?.nome_utilizador}</strong>?
            {deletingLicenca?.discord_id && (
              <span className="block mt-2 font-mono text-xs text-foreground bg-muted/60 p-2 rounded-lg border">
                Discord ID: {deletingLicenca.discord_id}
              </span>
            )}
            <span className="block mt-2 text-destructive font-medium">
              Esta ação removerá o utilizador da base de dados e libertará o Discord ID para permitir criar uma nova licença.
            </span>
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setDeletingLicenca(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={submittingDelete}
            onPress={handleDeleteSubmit}
            className="font-semibold"
          >
            {submittingDelete ? "A apagar..." : "Sim, Apagar Definitivamente"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Modal: Incidentes de Segurança & HWID Mismatch */}
      <Dialog isOpen={showIncidentesModal} onOpenChange={setShowIncidentesModal}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <ShieldAlertIcon className="size-5 text-amber-500" />
            Incidentes de Segurança & Divergência de HWID
          </DialogTitle>
          <DialogDescription>
            Registo de tentativas de acesso com máquinas não autorizadas ou chaves partilhadas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {loadingIncidentes ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-xs text-muted-foreground">
              <RotateCwIcon className="size-5 animate-spin text-primary" />
              <span>A carregar incidentes de segurança...</span>
            </div>
          ) : incidentes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-muted-foreground">
              <CheckCircle2Icon className="size-8 text-emerald-500 mb-2 opacity-80" />
              <p className="font-semibold text-foreground">Nenhum incidente registado</p>
              <p className="mt-0.5">Todas as tentativas de acesso correspondem aos computadores autorizados.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {incidentes.map((inc) => (
                <div
                  key={inc.id}
                  className="p-3.5 rounded-xl border bg-card/60 text-xs space-y-2 border-border/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="border-amber-500/30 text-amber-600 bg-amber-500/10 text-[10px]">
                        {inc.tipo || "HWID_MISMATCH"}
                      </Badge>
                      <span className="font-semibold text-foreground">
                        {inc.nome_utilizador || "Utilizador Desconhecido"}
                      </span>
                      {inc.discord_id && (
                        <span className="text-[11px] text-muted-foreground font-mono">
                          ({inc.discord_id})
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {new Date(inc.ts).toLocaleString("pt-PT")}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-lg bg-muted/40 font-mono text-[11px]">
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase">HWID Registado:</span>
                      <span className="text-foreground break-all">{inc.hwid_registado || "N/A"}</span>
                    </div>
                    <div>
                      <span className="text-amber-600 dark:text-amber-400 block text-[10px] uppercase">HWID Tentativa:</span>
                      <span className="text-amber-600 dark:text-amber-400 font-semibold break-all">{inc.hwid_tentativa || "N/A"}</span>
                    </div>
                  </div>

                  {inc.id_utilizador && (
                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        variant="outline"
                        size="xs"
                        onPress={() => {
                          handleResetHwid(inc.id_utilizador);
                          setShowIncidentesModal(false);
                        }}
                        className="text-xs text-amber-600 border-amber-500/30"
                      >
                        Libertar HWID para esta Licença
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setShowIncidentesModal(false)}
          >
            Fechar
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

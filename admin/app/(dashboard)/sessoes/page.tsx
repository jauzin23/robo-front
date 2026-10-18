"use client";

import * as React from "react";
import { apiGet, apiPost, apiDelete } from "@/lib/api";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Link from "next/link";
import {
  ActivityIcon,
  RotateCwIcon,
  ClockIcon,
  SearchIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ServerIcon,
  LaptopIcon,
  RadioIcon,
  CheckCircle2Icon,
  Trash2Icon,
  LayersIcon,
  AlertTriangleIcon,
  SquareIcon,
  CameraIcon,
  ChevronDownIcon,
  ZapIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  SessionScreenshotDialog,
  type ScreenshotData,
} from "@/components/session-screenshot-dialog";

export interface SessionConfig {
  goalType?: string;
  goalValue?: number;
  goalTime?: string;
  goalAction?: string;
  emergencyKey?: string;
  notifyDiscord?: boolean;
  cameraSensitivity?: string;
}

interface Sessao {
  id: string;
  nome_utilizador: string;
  utilizador_id: string;
  servidor: string;
  janela_processo?: string;
  hwid: string;
  inicio_em: string;
  fim_em?: string | null;
  duracao_segundos: number;
  estado: "ativa" | "concluida";
  tem_erro?: boolean;
  acoes_recolhidas?: number | null;
  acoes_restantes?: number | null;
  configuracao?: SessionConfig | null;
}

export default function SessoesPage() {
  const [sessoes, setSessoes] = React.useState<Sessao[]>([]);
  const [totalCount, setTotalCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [ativasOnly, setAtivasOnly] = React.useState(false);
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [debouncedFilter, setDebouncedFilter] = React.useState("");
  const [{ pageIndex, pageSize }, setPagination] = React.useState<PaginationState>({
    pageIndex: 0,
    pageSize: 15,
  });
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [stoppingId, setStoppingId] = React.useState<string | null>(null);
  const [showClearModal, setShowClearModal] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);

  // Debounce da pesquisa para não sobrecarregar a API
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedFilter(globalFilter);
      setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [globalFilter]);

  async function handleStopSession(id: string, executeAction = false) {
    try {
      setStoppingId(id);
      const res: any = await apiPost(`/admin/sessoes/${id}/parar`, { execute_action: executeAction });
      if (res?.dispatched_realtime) {
        toast.success(
          executeAction
            ? "Sessão interrompida e ação final executada no cliente!"
            : "Sessão interrompida instantaneamente no cliente!"
        );
      } else {
        toast.success("Comando de paragem enviado com sucesso.");
      }
      loadSessoes();
    } catch (err: any) {
      toast.error(err.message || "Erro ao parar sessão");
    } finally {
      setStoppingId(null);
    }
  }

  const [takingScreenshotId, setTakingScreenshotId] = React.useState<string | null>(null);
  const [screenshotData, setScreenshotData] = React.useState<ScreenshotData | null>(null);
  const [screenshotDialogOpen, setScreenshotDialogOpen] = React.useState(false);
  const [selectedScreenshotSessionId, setSelectedScreenshotSessionId] = React.useState<string>("");

  async function handleTakeScreenshot(id: string, windowTitle?: string) {
    if (takingScreenshotId) return;
    try {
      setTakingScreenshotId(id);
      setSelectedScreenshotSessionId(id);
      toast.loading("A solicitar captura de ecrã ao utilizador...", { id: "screenshot-req" });
      const res: any = await apiPost(`/admin/sessoes/${id}/screenshot`);
      toast.dismiss("screenshot-req");
      if (res && res.screenshot_b64) {
        setScreenshotData({
          screenshot_b64: res.screenshot_b64,
          width: res.width,
          height: res.height,
          duration_ms: res.duration_ms,
          timestamp: new Date().toISOString(),
          windowTitle: windowTitle || "FiveM",
        });
        setScreenshotDialogOpen(true);
        toast.success(`Captura obtida com sucesso em ${res.duration_ms || 0}ms!`);
      } else {
        toast.error("Resposta da captura inválida");
      }
    } catch (err: any) {
      toast.dismiss("screenshot-req");
      const msg = err.message || "";
      if (msg.includes("504") || msg.toLowerCase().includes("timeout") || msg.toLowerCase().includes("tempo limite")) {
        toast.error("Tempo limite excedido: o bot do cliente demorou a responder ao pedido.");
      } else if (msg.includes("desconect") || msg.includes("disconnect")) {
        toast.error("Cliente offline: o bot fechou ou perdeu a ligação em tempo real.");
      } else {
        toast.error(msg || "Erro ao obter captura de ecrã");
      }
    } finally {
      setTakingScreenshotId(null);
    }
  }

  const loadSessoes = React.useCallback(
    async (showToast = false) => {
      try {
        setLoading(true);
        const params = new URLSearchParams();
        params.set("limit", String(pageSize));
        params.set("offset", String(pageIndex * pageSize));
        if (ativasOnly) params.set("ativas_only", "true");
        if (debouncedFilter.trim()) params.set("q", debouncedFilter.trim());

        const res = await apiGet(`/admin/sessoes?${params.toString()}`);
        setSessoes(res.rows || []);
        setTotalCount(res.total || 0);
        if (showToast) toast.success("Sessões atualizadas.");
      } catch (err: any) {
        toast.error(err.message || "Falha ao carregar sessões");
      } finally {
        setLoading(false);
      }
    },
    [pageSize, pageIndex, ativasOnly, debouncedFilter],
  );

  React.useEffect(() => {
    loadSessoes();
  }, [loadSessoes]);

  async function handleDeleteSubmit() {
    if (!deletingId) return;
    try {
      setDeleting(true);
      await apiDelete(`/admin/sessoes/${deletingId}`);
      toast.success("Sessão eliminada.");
      setDeletingId(null);
      loadSessoes();
    } catch (err: any) {
      toast.error(err.message || "Erro ao eliminar sessão");
    } finally {
      setDeleting(false);
    }
  }

  async function handleClearConcluidas() {
    try {
      setClearing(true);
      const res = await apiDelete("/admin/sessoes?apenas_concluidas=true");
      toast.success(
        `${res.deleted ?? 0} sessões concluídas eliminadas.`,
      );
      setShowClearModal(false);
      loadSessoes();
    } catch (err: any) {
      toast.error(err.message || "Erro ao limpar sessões concluídas");
    } finally {
      setClearing(false);
    }
  }

  function formatDuracao(segundos: number) {
    const mins = Math.floor(segundos / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${segundos % 60}s`;
  }

  function formatGoalText(config?: SessionConfig | null): string {
    if (!config || !config.goalType) return "Padrão";
    switch (config.goalType) {
      case "complete":
        return "Concluir tudo";
      case "stop_at_one":
        return "Parar no 1";
      case "count":
        return `Meta: ${config.goalValue ?? 0}`;
      case "remaining":
        return `Restar: ${config.goalValue ?? 0}`;
      case "time":
        return `Hora: ${config.goalTime || "--:--"}`;
      case "none":
        return "Sem meta";
      default:
        return config.goalType;
    }
  }

  function formatActionText(action?: string): string {
    switch (action) {
      case "f8_quit":
        return "F8 Quit";
      case "shutdown_pc":
        return "Desligar PC";
      case "lock_windows":
        return "Bloquear Windows";
      case "stop_agent":
        return "Parar Agente";
      default:
        return action ? action : "F8 Quit";
    }
  }

  // TanStack Table columns
  const columns = React.useMemo<ColumnDef<Sessao>[]>(
    () => [
      {
        accessorKey: "nome_utilizador",
        header: "Utilizador",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-xs">
              {row.original.nome_utilizador.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-semibold text-foreground text-sm">
                {row.original.nome_utilizador}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                {row.original.utilizador_id}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "servidor",
        header: "Servidor",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 font-mono text-xs">
            <ServerIcon className="size-3.5 text-muted-foreground" />
            <span className="font-medium text-foreground">
              {row.original.servidor || "Padrão"}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "inicio_em",
        header: "Início",
        cell: ({ row }) => {
          const date = new Date(row.original.inicio_em);
          return (
            <div className="flex flex-col font-mono text-xs text-muted-foreground">
              <span className="text-foreground">
                {date.toLocaleDateString("pt-PT")}
              </span>
              <span className="text-[10px]">
                {date.toLocaleTimeString("pt-PT")}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "duracao_segundos",
        header: "Duração",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 font-mono text-xs text-foreground">
            <ClockIcon className="size-3.5 text-muted-foreground" />
            <span>{formatDuracao(row.original.duracao_segundos)}</span>
          </div>
        ),
      },
      {
        accessorKey: "hwid",
        header: "HWID e Janela",
        cell: ({ row }) => (
          <div className="flex flex-col font-mono text-xs">
            <span className="text-foreground">
              {row.original.hwid
                ? `${row.original.hwid.slice(0, 10)}...`
                : "N/A"}
            </span>
            <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
              {row.original.janela_processo && row.original.janela_processo !== "Desconhecida"
                ? row.original.janela_processo
                : "FiveM"}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "configuracao",
        header: "Meta e Ação",
        cell: ({ row }) => {
          const cfg = row.original.configuracao;
          const goalStr = formatGoalText(cfg);
          const actionStr = formatActionText(cfg?.goalAction);
          return (
            <div className="flex flex-col gap-1 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge
                  variant="outline"
                  className="font-medium text-[11px] px-1.5 py-0 border-border bg-muted/40 text-foreground"
                >
                  {goalStr}
                </Badge>
                <Badge
                  variant="secondary"
                  className="font-medium text-[11px] px-1.5 py-0 text-muted-foreground"
                >
                  {actionStr}
                </Badge>
              </div>
              {cfg?.emergencyKey && (
                <span className="text-[10px] text-muted-foreground font-mono">
                  Emergência: {cfg.emergencyKey}
                </span>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "acoes_recolhidas",
        header: "Cócós / Ações",
        cell: ({ row }) => {
          const recolhidas = row.original.acoes_recolhidas;
          const restantes = row.original.acoes_restantes;
          const hasData = typeof recolhidas === "number" && recolhidas > 0;

          return (
            <div className="flex flex-col font-mono text-xs">
              {hasData ? (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-foreground tabular-nums">
                    {recolhidas}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    recolhido(s)
                  </span>
                </div>
              ) : (
                <span className="text-muted-foreground/50">-</span>
              )}
              {typeof restantes === "number" && (
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {restantes} restante(s)
                </span>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "estado",
        header: "Estado",
        cell: ({ row }) => {
          const isAtiva = row.original.estado === "ativa";
          const temErro = Boolean(row.original.tem_erro);
          return (
            <div className="flex items-center gap-1.5 flex-wrap">
              {isAtiva && !temErro ? (
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-medium text-xs"
                >
                  Em Execução
                </Badge>
              ) : temErro ? (
                <Badge variant="destructive" className="text-xs font-medium">
                  Falhada
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-xs font-medium text-muted-foreground">
                  Concluída
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: "acoes",
        header: () => <div className="text-right">Ações</div>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.original.estado === "ativa" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs rounded-lg font-medium px-2 shadow-xs cursor-pointer border-border/80"
                  isDisabled={takingScreenshotId === row.original.id}
                  onPress={() => handleTakeScreenshot(row.original.id, row.original.janela_processo)}
                  title="Tirar print da tela do utilizador em tempo real"
                >
                  <CameraIcon className={`size-3 ${takingScreenshotId === row.original.id ? "animate-pulse text-primary" : ""}`} />
                  <span>{takingScreenshotId === row.original.id ? "A capturar..." : "Print"}</span>
                </Button>

                <DropdownMenuTrigger>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-7 gap-1 text-xs rounded-lg font-medium px-2 shadow-xs cursor-pointer"
                    isDisabled={stoppingId === row.original.id}
                    title="Parar sessão remotamente"
                  >
                    <SquareIcon className="size-2.5 fill-current" />
                    <span>{stoppingId === row.original.id ? "A parar..." : "Parar"}</span>
                    <ChevronDownIcon className="size-2.5 opacity-70 ml-0.5" />
                  </Button>
                  <DropdownMenu className="w-60" placement="bottom end">
                    <DropdownMenuItem onAction={() => handleStopSession(row.original.id, false)} className="cursor-pointer">
                      <SquareIcon className="size-3 text-muted-foreground mr-2 fill-current" />
                      <div>
                        <div className="font-semibold text-xs">Parar Apenas Agente</div>
                        <div className="text-[10px] text-muted-foreground">Termina o bot; mantém o jogo aberto</div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onAction={() => handleStopSession(row.original.id, true)} variant="destructive" className="cursor-pointer">
                      <ZapIcon className="size-3 mr-2" />
                      <div>
                        <div className="font-semibold text-xs">Parar e Executar Ação Final</div>
                        <div className="text-[10px] opacity-80">
                          {row.original.configuracao?.goalAction === "shutdown_pc"
                            ? "Para o bot e desliga o PC"
                            : row.original.configuracao?.goalAction === "lock_windows"
                            ? "Para o bot e bloqueia o Windows"
                            : "Para o bot e fecha o FiveM"}
                        </div>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenu>
                </DropdownMenuTrigger>
              </>
            )}
            <Link href={`/sessoes/${row.original.id}`}>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs rounded-lg border-border/80 hover:bg-primary/10 hover:text-primary hover:border-primary/40 font-medium"
              >
                <LayersIcon className="size-3 text-primary" />
                <span>Timeline</span>
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              onPress={() => setDeletingId(row.original.id)}
              title="Apagar sessão"
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    [],
  );

  const pagination = React.useMemo(
    () => ({ pageIndex, pageSize }),
    [pageIndex, pageSize],
  );

  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  const table = useReactTable({
    data: sessoes,
    columns,
    pageCount,
    state: { sorting, columnFilters, pagination },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onPaginationChange: setPagination,
    manualPagination: true,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Sessões e Execuções
          </h2>
          <p className="text-sm text-muted-foreground">
            Acompanhe em tempo real os clientes ativos e o histórico de
            execuções.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onPress={() => setShowClearModal(true)}
            className="gap-1.5 text-xs text-muted-foreground hover:text-destructive border-border/80"
          >
            <Trash2Icon className="size-3.5" />
            Limpar Concluídas
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadSessoes(true)}
            isDisabled={loading}
            className="gap-1.5 text-xs"
          >
            <RotateCwIcon className={loading ? "size-3.5 animate-spin text-primary" : "size-3.5"} />
            <span>{loading ? "A atualizar..." : "Atualizar"}</span>
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 min-w-[240px] max-w-md">
          <div className="relative w-full">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Pesquisar por utilizador, servidor ou HWID..."
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
        </div>

        {/* Filter Toggle */}
        <div className="flex items-center bg-muted/40 p-1 rounded-xl border text-xs">
          <button
            onClick={() => {
              setAtivasOnly(false);
              setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              !ativasOnly
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Todas as Sessões
          </button>
          <button
            onClick={() => {
              setAtivasOnly(true);
              setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              ativasOnly
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Apenas Ativas
          </button>
        </div>
      </div>

      {/* TanStack Table Card */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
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
            {loading && sessoes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground text-xs"
                >
                  A carregar sessões...
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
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
                  Nenhuma sessão registada com os filtros selecionados.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground select-none">
        <div>
          Total de <strong className="text-foreground">{totalCount}</strong> sessão(ões) registada(s).
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => table.previousPage()}
            isDisabled={!table.getCanPreviousPage() || loading}
            aria-label="Página anterior"
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="font-mono text-xs tabular-nums">
            Página {pageIndex + 1} de {pageCount}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => table.nextPage()}
            isDisabled={!table.getCanNextPage() || loading}
            aria-label="Página seguinte"
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      {/* Modal: Confirmar Eliminação Individual */}
      <Dialog
        isOpen={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Trash2Icon className="size-5" />
            Apagar Sessão
          </DialogTitle>
          <DialogDescription>
            Tem a certeza que deseja eliminar o registo desta sessão? Esta ação
            não pode ser revertida.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setDeletingId(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={deleting}
            onPress={handleDeleteSubmit}
            className="font-semibold"
          >
            {deleting ? "A apagar..." : "Sim, Apagar"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Modal: Confirmar Limpeza de Concluídas */}
      <Dialog
        isOpen={showClearModal}
        onOpenChange={(open) => !open && setShowClearModal(false)}
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Trash2Icon className="size-5" />
            Limpar Sessões Concluídas
          </DialogTitle>
          <DialogDescription>
            Tem a certeza que deseja apagar todas as sessões concluídas do
            histórico? As sessões em execução no momento não serão afetadas.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setShowClearModal(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={clearing}
            onPress={handleClearConcluidas}
            className="font-semibold"
          >
            {clearing ? "A limpar..." : "Sim, Limpar Tudo"}
          </Button>
        </DialogFooter>
      </Dialog>

      <SessionScreenshotDialog
        isOpen={screenshotDialogOpen}
        onOpenChange={setScreenshotDialogOpen}
        data={screenshotData}
        sessionId={selectedScreenshotSessionId}
      />
    </div>
  );
}

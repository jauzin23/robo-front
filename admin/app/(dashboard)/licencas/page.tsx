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
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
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
} from "lucide-react";
import { toast } from "sonner";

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
  const [licencas, setLicencas] = React.useState<Licenca[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  // Filter & Search states
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [tipoFilter, setTipoFilter] = React.useState<string>("todos");

  // Create Modal
  const [showCreateModal, setShowCreateModal] = React.useState(false);
  const [nomeUtilizador, setNomeUtilizador] = React.useState("");
  const [tipo, setTipo] = React.useState("vitalicio");
  const [discordId, setDiscordId] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  // Renew Modal
  const [renewingId, setRenewingId] = React.useState<string | null>(null);
  const [renewTipo, setRenewTipo] = React.useState("um_mes");
  const [renewing, setRenewing] = React.useState(false);

  // Revoke Modal
  const [revokingId, setRevokingId] = React.useState<string | null>(null);
  const [revoking, setRevoking] = React.useState(false);

  // Reset HWID state
  const [resettingId, setResettingId] = React.useState<string | null>(null);

  const loadLicencas = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const res = await apiGet("/admin/licencas?limit=200");
      setLicencas(res.rows || []);
      if (showToast) toast.success("Lista de licenças atualizada!");
    } catch (err: any) {
      toast.error(err.message || "Falha ao carregar licenças");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadLicencas();
  }, [loadLicencas]);

  // Create License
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

      toast.success("Licença criada com sucesso!", {
        description: `Chave: ${res.chave}`,
      });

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

  // Renew License
  async function handleRenewSubmit() {
    if (!renewingId) return;
    try {
      setRenewing(true);
      await apiPatch(`/admin/licencas/${renewingId}/renovar`, {
        tipo: renewTipo,
      });
      toast.success("Licença renovada com sucesso!");
      setRenewingId(null);
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao renovar licença");
    } finally {
      setRenewing(false);
    }
  }

  // Reset HWID
  async function handleResetHwid(id: string) {
    try {
      setResettingId(id);
      await apiPatch(`/admin/licencas/${id}/reset-hwid`);
      toast.success(
        "HWID libertado com sucesso! O utilizador pode vincular um novo PC.",
      );
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao resetar HWID");
    } finally {
      setResettingId(null);
    }
  }

  // Revoke License
  async function handleRevokeSubmit() {
    if (!revokingId) return;
    try {
      setRevoking(true);
      await apiDelete(`/admin/licencas/${revokingId}`);
      toast.success("Licença revogada com sucesso!");
      setRevokingId(null);
      loadLicencas();
    } catch (err: any) {
      toast.error(err.message || "Erro ao revogar licença");
    } finally {
      setRevoking(false);
    }
  }

  // Copy Key Helper
  async function handleCopyKey(chave: string) {
    const success = await copyToClipboard(chave);
    if (success) {
      setCopiedKey(chave);
      toast.success("Chave de licença copiada para a área de transferência!");
      setTimeout(() => setCopiedKey(null), 2500);
    } else {
      toast.error(
        "Não foi possível copiar automaticamente. Selecione a chave para copiar.",
      );
    }
  }

  // Filtered dataset
  const filteredData = React.useMemo(() => {
    return licencas.filter((item) => {
      // Type filter
      if (tipoFilter !== "todos" && item.chave_tipo !== tipoFilter) {
        return false;
      }
      // Global search filter
      if (!globalFilter) return true;
      const q = globalFilter.toLowerCase();
      return (
        item.nome_utilizador?.toLowerCase().includes(q) ||
        item.chave?.toLowerCase().includes(q) ||
        item.id?.toLowerCase().includes(q) ||
        (item.hwid && item.hwid.toLowerCase().includes(q))
      );
    });
  }, [licencas, globalFilter, tipoFilter]);

  // TanStack Table columns
  const columns = React.useMemo<ColumnDef<Licenca>[]>(
    () => [
      {
        accessorKey: "nome_utilizador",
        header: "Utilizador / ID",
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
                {row.original.id}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "chave",
        header: "Chave de Acesso",
        cell: ({ row }) => {
          const key = row.original.chave;
          const isCopied = copiedKey === key;
          return (
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="rounded-md border bg-muted/40 px-2 py-1 text-foreground">
                {key.slice(0, 10)}••••••••{key.slice(-4)}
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
            <div className="flex items-center gap-2">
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
              Livre para vincular
            </Badge>
          );
        },
      },
      {
        accessorKey: "chave_tipo",
        header: "Plano / Tipo",
        cell: ({ row }) => {
          const tipo = row.original.chave_tipo;
          if (tipo === "vitalicio") {
            return (
              <Badge
                variant="outline"
                className="gap-1 border-purple-500/30 text-purple-600 bg-purple-500/10 dark:text-purple-400 font-medium"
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
                className="gap-1 border-blue-500/30 text-blue-600 bg-blue-500/10 dark:text-blue-400 font-medium"
              >
                <CalendarIcon className="size-3" />1 Mês
              </Badge>
            );
          }
          return (
            <Badge variant="secondary" className="gap-1 font-medium">
              1 Semana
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
          const isExpired = expDate.getTime() < Date.now();

          return (
            <div className="flex flex-col text-xs font-mono">
              <span
                className={
                  isExpired
                    ? "text-destructive font-semibold line-through"
                    : "text-foreground"
                }
              >
                {expDate.toLocaleDateString("pt-PT")}
              </span>
              {isExpired && (
                <span className="text-[10px] text-destructive">Expirada</span>
              )}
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
            <div className="flex items-center justify-end gap-1.5">
              <Button
                variant="outline"
                size="xs"
                onPress={() => {
                  setRenewingId(lic.id);
                  setRenewTipo("um_mes");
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
                onPress={() => setRevokingId(lic.id)}
                className="text-muted-foreground hover:text-destructive rounded-md"
                title="Revogar Licença"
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
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    [],
  );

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
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Gestão de Licenças
          </h2>
        </div>

        <div className="flex items-center gap-3">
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
            size="sm"
            onPress={() => setShowCreateModal(true)}
            className="gap-1.5 text-xs font-semibold shadow-xs"
          >
            <PlusIcon className="size-4" />
            Nova Licença
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 min-w-[240px] max-w-md">
          <div className="relative w-full">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Pesquisar por utilizador, chave ou ID..."
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
        </div>

        {/* Plan Filter Badges */}
        <div className="flex items-center gap-1.5">
          {["todos", "vitalicio", "um_mes", "uma_semana"].map((t) => (
            <button
              key={t}
              onClick={() => setTipoFilter(t)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                tipoFilter === t
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {t === "todos"
                ? "Todos"
                : t === "vitalicio"
                  ? "Vitalício"
                  : t === "um_mes"
                    ? "1 Mês"
                    : "1 Semana"}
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
                  A carregar licenças...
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
          Total de <strong>{filteredData.length}</strong> licença(s)
          registada(s).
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

      {/* Modal: Criar Nova Licença */}
      <Dialog isOpen={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogHeader>
          <DialogTitle>Criar Nova Licença</DialogTitle>
          <DialogDescription>
            Gere uma chave criptográfica segura para um utilizador aceder ao bot
            VaiVarrer.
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
              Se fornecido, permite vincular ao bot de Discord.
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

      {/* Modal: Renovar Licença */}
      <Dialog
        isOpen={!!renewingId}
        onOpenChange={(open) => !open && setRenewingId(null)}
      >
        <DialogHeader>
          <DialogTitle>Renovar Licença</DialogTitle>
          <DialogDescription>
            Selecione o novo período de validade para esta chave de acesso.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Período de Renovação
            </label>
            <select
              value={renewTipo}
              onChange={(e) => setRenewTipo(e.target.value)}
              className="w-full rounded-2xl border bg-input/50 px-3 py-2 text-xs text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/30"
            >
              <option value="um_mes">+ 1 Mês (30 Dias)</option>
              <option value="uma_semana">+ 1 Semana (7 Dias)</option>
              <option value="vitalicio">Converter para Vitalício</option>
            </select>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onPress={() => setRenewingId(null)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              isDisabled={renewing}
              onPress={handleRenewSubmit}
              className="font-semibold"
            >
              {renewing ? "A renovar..." : "Confirmar Renovação"}
            </Button>
          </DialogFooter>
        </div>
      </Dialog>

      {/* Modal: Confirmar Revogação */}
      <Dialog
        isOpen={!!revokingId}
        onOpenChange={(open) => !open && setRevokingId(null)}
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <ShieldAlertIcon className="size-5" />
            Revogar Licença
          </DialogTitle>
          <DialogDescription>
            Tem a certeza que deseja revogar esta licença? O utilizador perderá
            o acesso imediato ao bot e o HWID será desvinculado.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setRevokingId(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={revoking}
            onPress={handleRevokeSubmit}
            className="font-semibold"
          >
            {revoking ? "A revogar..." : "Sim, Revogar Agora"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

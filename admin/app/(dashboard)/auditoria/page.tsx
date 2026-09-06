"use client";

import * as React from "react";
import { apiGet } from "@/lib/api";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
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
  ShieldCheckIcon,
  RotateCwIcon,
  SearchIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TerminalIcon,
  UserIcon,
} from "lucide-react";
import { toast } from "sonner";

interface LogAuditoria {
  id: string;
  acao: string;
  detalhes: string | null;
  criado_em: string;
  id_utilizador_afetado: string | null;
  id_administrador: string | null;
}

export default function AuditoriaPage() {
  const [logs, setLogs] = React.useState<LogAuditoria[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [globalFilter, setGlobalFilter] = React.useState("");

  const loadAuditoria = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const res = await apiGet("/admin/auditoria?limit=200");
      setLogs(res.rows || []);
      if (showToast) toast.success("Logs de auditoria atualizados!");
    } catch (err: any) {
      toast.error(err.message || "Falha ao carregar logs de auditoria");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAuditoria();
  }, [loadAuditoria]);

  // Filtered dataset
  const filteredData = React.useMemo(() => {
    if (!globalFilter) return logs;
    const q = globalFilter.toLowerCase();
    return logs.filter(
      (l) =>
        l.acao?.toLowerCase().includes(q) ||
        l.detalhes?.toLowerCase().includes(q) ||
        l.id_utilizador_afetado?.toLowerCase().includes(q) ||
        l.id_administrador?.toLowerCase().includes(q),
    );
  }, [logs, globalFilter]);

  const columns = React.useMemo<ColumnDef<LogAuditoria>[]>(
    () => [
      {
        accessorKey: "acao",
        header: "Ação Administrativa",
        cell: ({ row }) => (
          <div className="flex items-center gap-2 font-mono text-xs">
            <TerminalIcon className="size-3.5 text-primary" />
            <span className="font-semibold text-foreground">
              {row.original.acao}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "detalhes",
        header: "Detalhes do Evento",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.detalhes || "-"}
          </span>
        ),
      },
      {
        accessorKey: "id_utilizador_afetado",
        header: "Utilizador Afetado",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-foreground">
            {row.original.id_utilizador_afetado || "Sistema"}
          </span>
        ),
      },
      {
        accessorKey: "criado_em",
        header: "Data / Hora",
        cell: ({ row }) => {
          const d = new Date(row.original.criado_em);
          return (
            <div className="flex flex-col font-mono text-xs text-muted-foreground">
              <span className="text-foreground">
                {d.toLocaleDateString("pt-PT")}
              </span>
              <span className="text-[10px]">
                {d.toLocaleTimeString("pt-PT")}
              </span>
            </div>
          );
        },
      },
    ],
    [],
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Logs de Auditoria
          </h2>
          <p className="text-sm text-muted-foreground">
            Registo histórico e imutável de todas as ações administrativas
            realizadas no sistema.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onPress={() => loadAuditoria(true)}
          className="gap-1.5 text-xs"
        >
          <RotateCwIcon className="size-3.5" />
          Atualizar
        </Button>
      </div>

      {/* Search Filter */}
      <div className="flex items-center gap-3 max-w-md">
        <div className="relative w-full">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Pesquisar por ação, detalhes ou utilizador..."
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="pl-9 text-xs"
          />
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
                  A carregar logs de auditoria...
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
                  Nenhum log de auditoria registado.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div>
          Total de <strong>{filteredData.length}</strong> evento(s)
          registado(s).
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
    </div>
  );
}

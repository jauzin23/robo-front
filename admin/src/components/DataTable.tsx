import { Fragment, type ReactNode } from "react";
import { Loader, Text } from "@mantine/core";

import {
  Table,
  TableHead,
  TableHeader,
  TableRow,
  TableBody,
  TableCell,
} from "./ui/table";
export interface Column<T> {
  id?: string;
  key?: keyof T;
  header: string;
  render?: (item: T) => ReactNode;
}

export interface DataTableProps<T extends { id: string | number }> {
  data: T[];
  columns: Column<T>[];
  loading: boolean;
  emptyMessage: string;
  ariaLabel: string;
  details?: (item: T) => ReactNode;
  onRowClick?: (item: T) => void;
  loadingMessage?: string;
}

export function DataTable<T extends { id: string | number }>({
  data,
  columns,
  loading,
  emptyMessage,
  ariaLabel,
  details,
  onRowClick,
  loadingMessage = "A carregar…",
}: DataTableProps<T>) {
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={ariaLabel}
      tabIndex={0}
      aria-busy={loading}
    >
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column, index) => (
              <TableHead
                key={column.id ?? String(column.key ?? index)}
                scope="col"
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={columns.length}>
                <div className="table-message" role="status">
                  <Loader size="sm" />
                  <Text size="sm">{loadingMessage}</Text>
                </div>
              </TableCell>
            </TableRow>
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length}>
                <Text className="table-message" size="sm" c="dimmed">
                  {emptyMessage}
                </Text>
              </TableCell>
            </TableRow>
          ) : (
            data.map((item) => {
              const expanded = details?.(item);
              return (
                <Fragment key={item.id}>
                  <TableRow
                    onClick={onRowClick ? () => onRowClick(item) : undefined}
                    style={onRowClick ? { cursor: "pointer" } : undefined}
                  >
                    {columns.map((column, index) => (
                      <TableCell key={column.id ?? String(column.key ?? index)}>
                        {column.render
                          ? column.render(item)
                          : column.key !== undefined
                            ? String(item[column.key] ?? "—")
                            : null}
                      </TableCell>
                    ))}
                  </TableRow>
                  {expanded && (
                    <TableRow>
                      <TableCell colSpan={columns.length}>{expanded}</TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}

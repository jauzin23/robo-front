import { Fragment, type ReactNode } from "react";
import { Loader, Table, Text } from "@mantine/core";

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
      <Table striped highlightOnHover withRowBorders>
        <Table.Thead>
          <Table.Tr>
            {columns.map((column, index) => (
              <Table.Th
                key={column.id ?? String(column.key ?? index)}
                scope="col"
              >
                {column.header}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {loading ? (
            <Table.Tr>
              <Table.Td colSpan={columns.length}>
                <div className="table-message" role="status">
                  <Loader size="sm" />
                  <Text size="sm">{loadingMessage}</Text>
                </div>
              </Table.Td>
            </Table.Tr>
          ) : data.length === 0 ? (
            <Table.Tr>
              <Table.Td colSpan={columns.length}>
                <Text className="table-message" size="sm" c="dimmed">
                  {emptyMessage}
                </Text>
              </Table.Td>
            </Table.Tr>
          ) : (
            data.map((item) => {
              const expanded = details?.(item);
              return (
                <Fragment key={item.id}>
                  <Table.Tr
                    onClick={onRowClick ? () => onRowClick(item) : undefined}
                    style={onRowClick ? { cursor: "pointer" } : undefined}
                  >
                    {columns.map((column, index) => (
                      <Table.Td key={column.id ?? String(column.key ?? index)}>
                        {column.render
                          ? column.render(item)
                          : column.key !== undefined
                            ? String(item[column.key] ?? "—")
                            : null}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                  {expanded && (
                    <Table.Tr>
                      <Table.Td colSpan={columns.length}>{expanded}</Table.Td>
                    </Table.Tr>
                  )}
                </Fragment>
              );
            })
          )}
        </Table.Tbody>
      </Table>
    </div>
  );
}

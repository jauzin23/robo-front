import { Group, Pagination, Text } from "@mantine/core";

export interface PageControlProps {
  count: number;
  index: number;
  size: number;
  total: number;
  goto: (index: number) => void;
  loading?: boolean;
}

export function PageControl({
  count,
  index,
  size,
  total,
  goto,
  loading,
}: PageControlProps) {
  return (
    <Group justify="space-between" gap="md" py="sm">
      <Text size="sm" c="dimmed" role="status">
        {total === 0
          ? "0 resultados"
          : `${index * size + 1}–${Math.min((index + 1) * size, total)} de ${total}`}
      </Text>
      {count > 1 && (
        <Pagination
          total={count}
          value={index + 1}
          onChange={(page) => goto(page - 1)}
          disabled={loading}
          size="sm"
          getControlProps={(control) => ({
            "aria-label": `${control[0].toUpperCase()}${control.slice(1)} page`,
          })}
        />
      )}
    </Group>
  );
}

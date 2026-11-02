import type { CSSProperties, ReactNode } from "react";
import { Group, Stack, Text, UnstyledButton } from "@mantine/core";

export interface ResourceCardProps {
  header?: string;
  description?: string;
  icon?: ReactNode;
  children?: ReactNode;
  plus?: boolean;
  addLabel?: string;
  onClick?: () => void;
  titleStyles?: CSSProperties;
}

export function ResourceCard({
  header,
  description,
  icon,
  children,
  plus,
  addLabel = "Adicionar",
  onClick,
  titleStyles,
}: ResourceCardProps) {
  return (
    <UnstyledButton
      className="resource-card"
      onClick={onClick}
      aria-label={plus ? addLabel : header}
    >
      {plus ? (
        <span className="resource-card-add" aria-hidden>
          +
        </span>
      ) : (
        <Stack gap="xs">
          <Group gap="sm" wrap="nowrap">
            {icon}
            <Text fw={600} truncate style={titleStyles} title={header}>
              {header}
            </Text>
          </Group>
          {description && (
            <Text size="sm" c="dimmed">
              {description}
            </Text>
          )}
          {children}
        </Stack>
      )}
    </UnstyledButton>
  );
}

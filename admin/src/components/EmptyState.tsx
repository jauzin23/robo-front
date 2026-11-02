import type { ReactNode } from "react";
import { Center, Stack, Text, Title } from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

export interface EmptyStateProps {
  icon: IconDefinition;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Center py="xl" px="md">
      <Stack align="center" gap="sm" maw={420} ta="center">
        <FontAwesomeIcon
          icon={icon}
          size="3x"
          style={{ opacity: 0.4, color: "var(--mantine-color-text)" }}
          aria-hidden="true"
        />
        <Title order={3} size="h4" fw={600}>
          {title}
        </Title>
        {description && (
          <Text size="sm" c="dimmed">
            {description}
          </Text>
        )}
        {action && <div style={{ marginTop: 8 }}>{action}</div>}
      </Stack>
    </Center>
  );
}

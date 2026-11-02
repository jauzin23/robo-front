import type { ReactNode } from "react";
import { Group, Stack, Text, Title } from "@mantine/core";

export interface SectionProps {
  header: string;
  summary?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export function Section({
  header,
  summary,
  children,
  collapsible,
  defaultCollapsed,
}: SectionProps) {
  if (collapsible) {
    return (
      <details className="settings-section" open={!defaultCollapsed}>
        <summary className="section-heading">
          <Text component="span" fw={600}>
            {header}
          </Text>
          {summary && (
            <Text component="span" size="sm" c="dimmed">
              {" "}
              {summary}
            </Text>
          )}
        </summary>
        <Stack gap="sm">{children}</Stack>
      </details>
    );
  }
  return (
    <section className="settings-section">
      <Group className="section-heading" gap="sm" align="baseline">
        <Title order={2} size="h4">
          {header}
        </Title>
        {summary && (
          <Text size="sm" c="dimmed">
            {summary}
          </Text>
        )}
      </Group>
      <Stack gap="sm">{children}</Stack>
    </section>
  );
}

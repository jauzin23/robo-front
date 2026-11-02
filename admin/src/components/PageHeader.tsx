import type { ReactNode } from "react";
import { Group, Stack, Text, Title } from "@mantine/core";

export interface PageHeaderProps {
  /** Page title - can be a string or custom ReactNode */
  title: ReactNode;
  /** Optional descriptive subtitle or summary */
  subtitle?: ReactNode;
  /** Optional breadcrumb elements or navigation hint */
  breadcrumb?: ReactNode;
  /** Optional actions slot (buttons, menus, filters) */
  actions?: ReactNode;
  /** Extra CSS classes */
  className?: string;
  /** Test identifier */
  "data-testid"?: string;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumb,
  actions,
  className,
  "data-testid": testId = "page-header",
}: PageHeaderProps) {
  return (
    <header
      className={`page-heading ${className ?? ""}`.trim()}
      data-testid={testId}
    >
      <Stack gap="xs">
        {breadcrumb && (
          <nav aria-label="Breadcrumbs" className="page-header-breadcrumb">
            {typeof breadcrumb === "string" ? (
              <Text size="xs" c="dimmed">
                {breadcrumb}
              </Text>
            ) : (
              breadcrumb
            )}
          </nav>
        )}

        <Group
          justify="space-between"
          align="center"
          wrap="wrap"
          gap="md"
          className="page-header-main"
        >
          <Stack gap={2} className="page-header-titles">
            {typeof title === "string" ? (
              <Title order={1} size="h3">
                {title}
              </Title>
            ) : (
              title
            )}
            {subtitle && (
              <Text size="sm" c="dimmed" className="page-header-subtitle">
                {subtitle}
              </Text>
            )}
          </Stack>

          {actions && (
            <Group
              gap="xs"
              wrap="wrap"
              align="center"
              className="page-header-actions"
            >
              {actions}
            </Group>
          )}
        </Group>
      </Stack>
    </header>
  );
}

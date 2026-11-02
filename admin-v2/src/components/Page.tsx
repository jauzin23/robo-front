import type { ReactNode } from "react";
import { Container, Group, Title } from "@mantine/core";

export interface PageProps {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function Page({ title, actions, children }: PageProps) {
  return (
    <>
      <div className="page-heading">
        {actions ? (
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Title order={1} size="h3">
              {title}
            </Title>
            <Group gap="xs">{actions}</Group>
          </Group>
        ) : (
          <Title order={1} size="h3">
            {title}
          </Title>
        )}
      </div>
      <Container size="xl" mx={0} className="page-content">
        {children}
      </Container>
    </>
  );
}

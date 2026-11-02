import type { ReactNode } from "react";
import { Container } from "@mantine/core";
import { PageHeader } from "./PageHeader";

export interface PageProps {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Page({
  title,
  subtitle,
  breadcrumb,
  actions,
  children,
  className,
}: PageProps) {
  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumb={breadcrumb}
        actions={actions}
      />
      <Container
        size="xl"
        mx={0}
        className={`page-content ${className ?? ""}`.trim()}
      >
        {children}
      </Container>
    </>
  );
}

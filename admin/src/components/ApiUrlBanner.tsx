import { useState } from "react";
import { Alert, Anchor, Text } from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTriangleExclamation,
  faSliders,
} from "@fortawesome/free-solid-svg-icons";
import { NavLink } from "react-router";
import { getApiUrl } from "../api/client";

export interface ApiUrlBannerProps {
  apiUrl?: string;
  isDev?: boolean;
  customUrl?: string | null;
}

export function ApiUrlBanner({
  apiUrl: propApiUrl,
  isDev: propIsDev,
  customUrl: propCustomUrl,
}: ApiUrlBannerProps = {}) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return null;
  }

  const resolvedApiUrl = propApiUrl ?? getApiUrl();
  const isDev =
    propIsDev ??
    (typeof import.meta !== "undefined" && Boolean(import.meta.env?.DEV));
  const isFallbackProd = resolvedApiUrl === "https://vaivarrer.jauzin23.com";
  const savedUrl =
    propCustomUrl !== undefined
      ? propCustomUrl
      : typeof window !== "undefined"
        ? window.localStorage.getItem("admin_api_url")
        : null;

  // 1. Fallback de produção em ambiente dev (sem override explícito)
  if (isDev && isFallbackProd && !savedUrl) {
    return (
      <Alert
        color="danger"
        title="Aviso: API de Produção em Desenvolvimento"
        icon={<FontAwesomeIcon icon={faTriangleExclamation} />}
        m="md"
        role="alert"
        withCloseButton
        onClose={() => setDismissed(true)}
      >
        <Text size="sm">
          A aplicação está a comunicar com a API de produção (
          <strong>{resolvedApiUrl}</strong>) em ambiente de desenvolvimento
          local. Para apontar para a sua API local (ex: http://127.0.0.1:3001),
          configure o endereço em{" "}
          <Anchor component={NavLink} to="/definicoes" fw={600}>
            Definições
          </Anchor>
          .
        </Text>
      </Alert>
    );
  }

  // 2. Override manual ativo em localStorage
  if (savedUrl) {
    return (
      <Alert
        color="warning"
        title="URL de API Personalizada Ativa"
        icon={<FontAwesomeIcon icon={faSliders} />}
        m="md"
        role="status"
        withCloseButton
        onClose={() => setDismissed(true)}
      >
        <Text size="sm">
          A utilizar URL de API configurada manualmente:{" "}
          <strong>{savedUrl}</strong>. Pode alterar ou restaurar o valor
          predefinido em{" "}
          <Anchor component={NavLink} to="/definicoes" fw={600}>
            Definições
          </Anchor>
          .
        </Text>
      </Alert>
    );
  }

  return null;
}

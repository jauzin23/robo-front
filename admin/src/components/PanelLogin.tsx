import { useState } from "react";
import {
  Alert,
  Button,
  Center,
  Paper,
  PasswordInput,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { getApiUrl, setApiUrl } from "../api/client";
import { login } from "../api/panelSession";
import logo from "../assets/logo.png";

export function PanelLogin() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [base, setBase] = useState(getApiUrl);
  return (
    <Center mih="100dvh" p="md">
      <Paper withBorder shadow="sm" p="xl" radius="md" w="100%" maw={400}>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            const key = String(new FormData(form).get("key") ?? "");
            form.reset();
            setBusy(true);
            setError("");
            try {
              await login(base, key);
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Não foi possível iniciar sessão.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Stack>
            <img src={logo} alt="" width={40} height={40} />
            <Title order={1} size="h2">
              VaiVarrer Admin
            </Title>
            <Text size="sm" c="dimmed" style={{ overflowWrap: "anywhere" }}>
              Confirma o servidor antes de introduzires a chave.
              <br />
              {base || window.location.origin}
            </Text>
            {localStorage.getItem("admin_api_url") && (
              <Button
                variant="subtle"
                disabled={busy}
                onClick={() => {
                  setApiUrl(null);
                  setBase(getApiUrl());
                }}
              >
                Repor servidor predefinido
              </Button>
            )}
            <PasswordInput
              name="key"
              label="Chave de administração"
              autoComplete="current-password"
              required
              disabled={busy}
            />
            {error && (
              <Alert color="red" role="alert">
                {error}
              </Alert>
            )}
            <Button loading={busy} type="submit">
              Iniciar sessão
            </Button>
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}

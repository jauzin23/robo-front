import { useEffect, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { Search, X } from "lucide-react";
import { Link } from "react-router";
import { listSessoes, listLicencas } from "../api";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

export function AdminSearch() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [q] = useDebouncedValue(value.trim(), 300);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const enabled = open && q.length >= 2;
  const sessions = useQuery({
    queryKey: ["finder", "sessions", q],
    enabled,
    queryFn: () => listSessoes({ limit: 4, q }),
    gcTime: 0,
    retry: false,
  });
  const licenses = useQuery({
    queryKey: ["finder", "licenses", q],
    enabled,
    queryFn: () => listLicencas({ limit: 4, q }),
    gcTime: 0,
    retry: false,
  });
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setValue("");
      }}
    >
      <Dialog.Trigger asChild>
        <Button
          className="vv-search"
          variant="ghost"
          aria-label="Pesquisar sessões e licenças"
        >
          <Search />
          <span>Pesquisar sessões e licenças</span>
          <kbd>Ctrl K</kbd>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="vv-overlay" />
        <Dialog.Content className="vv-dialog" aria-describedby={undefined}>
          <Dialog.Title>Pesquisa rápida</Dialog.Title>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Nome, identificador ou servidor"
            aria-label="Pesquisar"
            maxLength={100}
          />
          <Dialog.Close asChild>
            <Button size="icon-sm" variant="ghost" aria-label="Fechar pesquisa">
              <X />
            </Button>
          </Dialog.Close>
          {enabled && q === value.trim() && (
            <>
              {sessions.isFetching || licenses.isFetching ? (
                <p>A pesquisar…</p>
              ) : null}
              {(sessions.isError || licenses.isError) && (
                <p role="alert">Alguns resultados estão indisponíveis.</p>
              )}
              {sessions.data?.rows.map((s) => (
                <Dialog.Close asChild key={s.id}>
                  <Link to={"/sessoes/" + s.id}>
                    <Badge variant="secondary">Sessão</Badge>
                    {s.nome_utilizador} · {s.servidor} ·{" "}
                    {new Date(s.inicio_em).toLocaleString("pt-PT")}
                  </Link>
                </Dialog.Close>
              ))}
              {licenses.data?.rows.map((l) => (
                <Dialog.Close asChild key={l.id}>
                  <Link to="/licencas" state={{ licenseId: l.id }}>
                    <Badge variant="secondary">Licença</Badge>
                    {l.nome_utilizador} · {l.status}
                  </Link>
                </Dialog.Close>
              ))}
              {!sessions.data?.rows.length &&
                !licenses.data?.rows.length &&
                sessions.isSuccess &&
                licenses.isSuccess && <p>Sem resultados.</p>}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

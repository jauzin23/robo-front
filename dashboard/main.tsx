import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Expand, LogOut, ImageOff } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Progress } from "./ui/progress";
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "./ui/dialog";
import "@fontsource-variable/inter/index.css";
import "./style.css";

type Session = {
  state: "running" | "waiting" | "paused" | "offline" | "idle";
  version: string;
  server: string;
  ms: number;
  left: number | null;
  total: number | null;
  images: boolean;
  previewReason?: "no_presence" | "stale" | "paused" | "disabled" | "available" | "awaiting_frame";
  expires: number;
  remainingMs: number;
  seen: string;
  clock: string;
  received: number;
};
type Frame = { url: string; until: number };
const labels = {
  running: "Em curso",
  paused: "Em pausa",
  offline: "Ligação perdida",
  waiting: "A iniciar",
  idle: "Sem sessão em curso",
};
const retry = (response: Response) =>
  Math.max(5000, Number(response.headers.get("Retry-After") || 10) * 1000);
function clock(ms: number) {
  const n = Math.floor(ms / 1000);
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
function Summary({ s, frame }: { s: Session; frame: Frame | null }) {
  const [now, tick] = useState(performance.now());
  useEffect(() => {
    const id = setInterval(() => tick(performance.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (s.state === "idle")
    return (
      <section>
        <h1>{labels.idle}</h1>
        <p>
          Quando iniciares uma sessão no computador, podes acompanhá-la aqui.
        </p>
      </section>
    );
  const elapsed = Math.max(0, now - s.received);
  const freshFor = Math.max(
    0,
    15000 - (Date.parse(s.clock) - Date.parse(s.seen)),
  );
  const running = s.state === "running";
  const state = running && elapsed >= freshFor ? "offline" : s.state;
  const count = s.total != null && s.left != null ? s.total - s.left : null;
  const percent =
    s.total && count != null ? Math.round((count / s.total) * 100) : null;
  return (
    <>
      <p className="status">
        <b data-state={state}>{labels[state]}</b>
        {s.server && " · " + s.server}
      </p>
      <strong className="timer">
        {clock(s.ms + (running ? Math.min(elapsed, freshFor) : 0))}
      </strong>
      <h1>
        {s.left == null
          ? "A aguardar a primeira leitura"
          : s.left === 1
            ? "Falta 1 coco"
            : "Faltam " + s.left + " cocos"}
      </h1>
      <div className="row">
        <span>{count == null ? "—" : count + " de " + s.total}</span>
        <b>{percent == null ? "—" : percent + "%"}</b>
      </div>
      <Progress
        aria-label="Cocos recolhidos"
        value={percent}
        className="h-1.5 bg-[#e6e6ea]"
      />
      {frame && state === "running" && frame.until > now ? (
        <Dialog>
          <DialogTrigger className="camera" aria-label="Ampliar imagem">
            <img src={frame.url} alt="Imagem do jogo" />
            <span>
              <Expand size={16} />
            </span>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="sm:max-w-5xl">
            <DialogTitle>Imagem da sessão</DialogTitle>
            <img
              className="w-full"
              src={frame.url}
              alt="Imagem ampliada do jogo"
            />
          </DialogContent>
          <p className="age">
            Atualizada há{" "}
            {Math.max(0, Math.floor((6000 + now - frame.until) / 1000))} s
          </p>
        </Dialog>
      ) : (
        <div className="camera">
          <ImageOff size={20} />
          <span>
            {s.previewReason === "no_presence"
              ? "Sem sinal do motor. Confirma a atualização no PC."
              : state === "offline" ? "Ligação ao PC interrompida"
              : state === "paused" ? "Imagem em pausa"
              : s.previewReason === "disabled" ? "Imagens desativadas no servidor"
              : "A aguardar imagem da janela do jogo"}
            {s.seen && state !== "running" && (
              <small className="block">Última leitura às {new Date(s.seen).toLocaleTimeString("pt-PT")}</small>
            )}
          </span>
        </div>
      )}
    </>
  );
}
function App() {
  const [active, setActive] = useState(true),
    [session, setSession] = useState<Session | null>(null),
    [frame, setFrame] = useState<Frame | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!active) return;
    let control = new AbortController(),
      statusTimer = 0,
      imageTimer = 0,
      expiry = 0,
      clearTimer = 0,
      url = "",
      version = "";
    function clear() {
      window.clearTimeout(clearTimer);
      if (url) URL.revokeObjectURL(url);
      url = "";
      setFrame(null);
    }
    function stop() {
      control.abort();
      clear();
      window.clearTimeout(statusTimer);
      window.clearTimeout(imageTimer);
      window.clearTimeout(expiry);
      version = "";
      setSession(null);
    }
    function expired() {
      stop();
      setActive(false);
    }
    async function preview(id: string, signal: AbortSignal) {
      let delay = 2000;
      const start = performance.now();
      try {
        const r = await fetch("/api/me/preview", {
          headers: { "X-Session": id },
          signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
        });
        if (signal.aborted || version !== id) return;
        if (r.status === 401) return expired();
        if (r.status === 429) delay = retry(r);
        if (
          r.status === 200 &&
          r.headers.get("content-type") === "image/jpeg"
        ) {
          const blob = await r.blob();
          if (signal.aborted || version !== id) return;
          const until = start + Number(r.headers.get("X-Remaining-Ms"));
          clear();
          if (until > performance.now()) {
            url = URL.createObjectURL(blob);
            setFrame({ url, until });
            clearTimer = window.setTimeout(clear, until - performance.now());
          }
        } else clear();
      } catch {
        if (!signal.aborted && version === id) clear();
      }
      if (!signal.aborted && version === id)
        imageTimer = window.setTimeout(() => preview(id, signal), delay);
    }
    async function refresh(signal: AbortSignal) {
      let delay = 5000;
      try {
        const r = await fetch("/api/me/session", {
          signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
        });
        if (signal.aborted) return;
        if (r.status === 401) return expired();
        if (!r.ok) {
          delay = retry(r);
          throw Error();
        }
        const s: Session = await r.json();
        if (signal.aborted) return;
        setError("");
        setSession({ ...s, received: performance.now() });
        window.clearTimeout(expiry);
        expiry = window.setTimeout(expired, Math.max(0, s.remainingMs));
        if (s.state === "idle") delay = 12000;
        const next = s.images ? s.version : "";
        if (version !== next) {
          clear();
          window.clearTimeout(imageTimer);
          version = next;
          if (next) void preview(next, signal);
        }
      } catch {
        if (signal.aborted) return;
        version = "";
        clear();
        window.clearTimeout(imageTimer);
        setSession(null);
        setError("Ligação interrompida. A tentar novamente…");
      }
      statusTimer = window.setTimeout(() => refresh(signal), delay);
    }
    function resume() {
      stop();
      if (!document.hidden) {
        control = new AbortController();
        void refresh(control.signal);
      }
    }
    document.addEventListener("visibilitychange", resume);
    resume();
    return () => {
      document.removeEventListener("visibilitychange", resume);
      stop();
    };
  }, [active]);
  async function auth(key?: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        key === undefined ? "/api/web/logout" : "/api/web/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chave: key }),
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!r.ok) {
        setError(
          r.status === 429
            ? "Demasiadas tentativas. Tenta novamente mais tarde."
            : r.status === 401
              ? "Chave inválida ou expirada."
              : "Não foi possível concluir o pedido.",
        );
        return;
      }
      setActive(key !== undefined);
    } catch {
      setError("Não foi possível contactar o servidor.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <b>
          <img src="/app-logo.png" alt="" />
          VaiVarrer
        </b>
        {active && session && (
          <Button variant="ghost" disabled={busy} onClick={() => auth()}>
            <LogOut /> Sair
          </Button>
        )}
      </header>
      <main>
        {!active ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void auth(
                String(new FormData(e.currentTarget).get("key")).trim(),
              );
            }}
          >
            <h1>Acompanhar sessão</h1>
            <label htmlFor="key">Chave de licença</label>
            <Input
              type="password"
              id="key"
              name="key"
              required
              maxLength={256}
              autoComplete="off"
            />
            <Button disabled={busy} type="submit">
              {busy ? "A entrar…" : "Entrar"}
            </Button>
            <p>O acesso termina ao fim de 6 horas.</p>
          </form>
        ) : session ? (
          <Summary key={session.version} s={session} frame={frame} />
        ) : (
          !error && <p>A ligar…</p>
        )}
        {error && <p role="alert">{error}</p>}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BookOpen,
  HelpCircle,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
} from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

const sections = [
  { id: "intro", label: "Introdução", icon: BookOpen },
  { id: "setup", label: "Como Começar", icon: Workflow },
  { id: "running", label: "Durante a Sessão", icon: Play },
  { id: "gameplay", label: "Definições no Jogo", icon: SlidersHorizontal },
  { id: "safety", label: "Boas Práticas e Dicas", icon: ShieldCheck },
];

export default function GuidePage() {
  const [activeId, setActiveId] = useState<string>("intro");

  const scrollToSection = (id: string) => {
    setActiveId(id);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl xl:max-w-7xl flex-1 flex-col gap-6 px-6 sm:px-8 py-6">
      {/* Page header */}
      <div className="flex flex-col gap-1.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Manual de Utilização
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Instruções e recomendações essenciais para utilizar o VaiVarrer com
            máxima facilidade.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[220px_1fr]">
        <aside className="hidden flex-col gap-1 lg:flex sticky top-4 self-start">
          <span className="px-3 pb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Nesta página
          </span>
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToSection(s.id)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors text-left cursor-pointer",
                activeId === s.id
                  ? "bg-secondary text-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
              )}
            >
              <s.icon className="size-3.5 shrink-0" />
              <span>{s.label}</span>
            </button>
          ))}
        </aside>

        <div className="flex flex-col gap-8 min-w-0">
          <Section
            id="intro"
            chapter="01"
            title="Introdução"
            description="Visão geral do teu assistente de automação."
          >
            <p className="text-xs leading-relaxed text-muted-foreground">
              O <strong className="text-foreground">VaiVarrer</strong> é um
              assistente concebido para automatizar as tarefas de serviço
              comunitário em servidores de FiveM RP.
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Através da nossa aplicação, o teu personagem é conduzido ao longo
              dos pontos e recolhe com movimentos naturais (para evitar
              suspeitas de cheats), poupando-te tempo ao utilizador.
            </p>
            <aside
              aria-labelledby="session-captures"
              className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5 text-xs leading-relaxed text-muted-foreground"
            >
              <h3
                id="session-captures"
                className="flex items-center gap-2 font-semibold text-foreground"
              >
                <ShieldCheck aria-hidden="true" className="size-4" />
                Capturas de ecrã durante a sessão
              </h3>
              <p>
                Antes de iniciares uma sessão, lê e aceita as condições de
                partilha no Discord do VaiVarrer. Durante a sessão, um
                administrador pode pedir uma captura para diagnosticar problemas,
                mesmo quando estás ausente. A aplicação envia a imagem para o
                painel de administração sem pedir nova confirmação a cada captura.
              </p>
              <p>
                A captura pode incluir outras janelas ou notificações visíveis
                sobre o FiveM. Em versões anteriores, pode incluir o monitor
                inteiro. Termina a sessão antes de abrires conteúdo privado ou
                se quiseres interromper a partilha.
              </p>
            </aside>
          </Section>

          <Section
            id="setup"
            chapter="02"
            title="Como Começar"
            description="Passo a passo simples para iniciar a tua primeira sessão."
          >
            <ol className="flex flex-col gap-3 text-xs text-muted-foreground">
              <Step n={1}>
                No painel principal (
                <strong className="text-foreground">Centro de Controlo</strong>
                ), clica no seletor de servidores e escolhe o teu servidor de
                FiveM. Podes aceder ao separador <em>Servidores</em> para
                confirmar a disponibilidade do teu servidor.
              </Step>
              <Step n={2}>
                No seletor de janelas ao lado, confirma que a janela aberta do
                teu <strong className="text-foreground">FiveM</strong> está
                selecionada. A aplicação reconhece e lista automaticamente o
                jogo em execução.
              </Step>
              <Step n={3}>
                Dentro do FiveM, posiciona o teu personagem em qualquer zona
                onde se efetue o serviço comunitário.
              </Step>
              <Step n={4}>
                Clica no botão{" "}
                <span className="font-semibold text-foreground">
                  Iniciar Agente
                </span>
                . A aplicação iniciará uma contagem decrescente de 5 segundos,
                dando-te tempo confortável para alternares com{" "}
                <Kbd className="text-[10px]">Alt</Kbd> +{" "}
                <Kbd className="text-[10px]">Tab</Kbd> para o jogo.
              </Step>
            </ol>
          </Section>

          <Section
            id="running"
            chapter="03"
            title="Durante a Sessão"
            description="Como acompanhar o trabalho e controlar a execução a qualquer instante."
          >
            <p className="text-xs leading-relaxed text-muted-foreground">
              Assim que a contagem terminar e a janela do FiveM estiver em foco,
              o assistente assume o controlo dos movimentos.
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-border bg-muted/20 p-3.5 mt-1">
              <Shortcut
                keys={["Q"]}
                label="Paragem instantânea a qualquer momento no FiveM"
              />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Quando terminares ou interromperes o trabalho, o painel apresenta
              a duração total da sessão e permite-te reiniciar uma nova sessão
              com apenas um clique ou regressar ao Centro de Controlo.
            </p>
          </Section>

          <Section
            id="gameplay"
            chapter="04"
            title="Definições no Jogo"
            description="Requisitos para o correto funcionamento."
          >
            <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
              <Bullet>
                <strong className="text-foreground">
                  Ecrã Inteiro (Fullscreen Exclusive)
                </strong>
                : Configura o FiveM em modo Ecrã Inteiro Exclusivo nas opções
                gráficas do jogo.
              </Bullet>
              <Bullet>
                <strong className="text-foreground">
                  Câmara em Primeira Pessoa
                </strong>
                : O jogo deve esta na perspetiva de primeira pessoa.
              </Bullet>
              <Bullet>
                <strong className="text-foreground">
                  Alinhamento Inicial da Visão
                </strong>
                : Ao iniciar a sessão, mantém a câmara nivelada com a linha do
                horizonte (olhar reto em frente). Evita iniciar com a visão
                totalmente inclinada para o chão ou virada para o céu.
              </Bullet>
            </ul>
          </Section>

          <Section
            id="safety"
            chapter="05"
            title="Boas Práticas e Dicas"
            description="Recomendações para uma experiência tranquila e sem interrupções."
          >
            <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
              <Bullet>
                <strong className="text-foreground">
                  Não intervir nos periféricos
                </strong>
                : Evita mexer manualmente no rato ou carregar nas teclas de
                movimento enquanto a automação estiver ativa.
              </Bullet>
              <Bullet>
                <strong className="text-foreground">
                  Manter a janela do jogo ativa
                </strong>
                : Mantém a janela do FiveM em primeiro plano e não desligues
                monitores secundários durante a sessão ativa.
              </Bullet>
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({
  id,
  chapter,
  title,
  description,
  children,
}: {
  id: string;
  chapter: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex flex-col gap-3 scroll-mt-6">
      <div className="flex flex-col gap-1 border-b border-border pb-3">
        <div className="flex items-center gap-2.5">
          <Badge
            variant="outline"
            className="font-mono text-[9px] uppercase tracking-wider font-medium"
          >
            Cap. {chapter}
          </Badge>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {title}
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-center gap-2.5">
        <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary leading-none text-center tabular-nums select-none">
          {n}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          Passo {n}
        </span>
      </div>
      <div className="ml-7 leading-relaxed">{children}</div>
    </li>
  );
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1">
        {keys.map((k) => (
          <Kbd key={k} className="text-xs font-mono">
            {k}
          </Kbd>
        ))}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className="mt-1.5 size-1.5 flex-shrink-0 rounded-full bg-primary"
        aria-hidden="true"
      />
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}

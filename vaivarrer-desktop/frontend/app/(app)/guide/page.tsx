"use client";

import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight, BookOpen, Cpu, Shield, TriangleAlert, Workflow, HelpCircle } from "lucide-react"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Kbd } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

const sections = [
  { id: "intro", label: "Introdução", icon: BookOpen },
  { id: "deps", label: "Configuração Inicial", icon: Workflow },
  { id: "running", label: "Executar o agente", icon: Cpu },
  { id: "gameplay", label: "Configurações de Jogo", icon: TriangleAlert },
  { id: "safety", label: "Segurança e Boas Práticas", icon: Shield },
  { id: "faq", label: "Perguntas Frequentes", icon: HelpCircle },
]

const faq = [
  {
    q: "O VaiVarrer funciona em modo de ecrã inteiro?",
    a: "Sim. O VaiVarrer foi desenhado para operar com o FiveM em modo Ecrã Inteiro Exclusivo (Exclusive Fullscreen), garantindo a máxima precisão da injeção nativa SendInput sem interferências de foco.",
  },
  {
    q: "A minha conta está segura com a automação?",
    a: "A nossa tecnologia opera ao nível do hardware (scancodes DirectInput nativos com baixo nível Win32), tornando as ações fluidas e indistinguíveis de inputs humanos regulares.",
  },
  {
    q: "Preciso de instalar drivers adicionais ou reiniciar o computador?",
    a: "Não. A arquitetura Plug & Play executa inteiramente em memória RAM, sem necessidade de drivers no kernel nem reinícios do sistema.",
  },
  {
    q: "Posso usar a minha licença em vários computadores?",
    a: "A licença do VaiVarrer está vinculada de forma segura ao identificador de hardware (HWID) do teu computador. Para transferir para uma nova máquina, podes solicitar o reset através do painel de suporte.",
  },
]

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
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-6">
      {/* Page header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            Manual de Utilização
          </h1>
          <p className="text-xs text-muted-foreground">
            Instruções completas para configurar e operar o agente de automação.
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
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              )}
            >
              <s.icon className="size-3.5 shrink-0" />
              <span>{s.label}</span>
            </button>
          ))}
          <Separator className="my-3" />
          <div className="flex flex-col gap-2 px-3 text-xs text-muted-foreground">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider">Recursos</span>
            <Link href="/" className="hover:text-foreground transition-colors">
              Centro de Controlo
            </Link>
            <Link href="/servers" className="hover:text-foreground transition-colors">
              Servidores Suportados
            </Link>
            <Link href="/profile" className="hover:text-foreground transition-colors">
              Estado da Licença
            </Link>
          </div>
        </aside>

        <div className="flex flex-col gap-8 min-w-0">
          <Section
            id="intro"
            chapter="01"
            title="Introdução"
            description="Visão geral do software VaiVarrer."
          >
            <p className="text-xs leading-relaxed text-muted-foreground">
              O VaiVarrer é uma solução nativa de automação para o serviço comunitário em servidores de FiveM. Através do painel tens acesso ao modelo neural calibrado que opera diretamente na tua máquina.
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Todo o processamento e as decisões visuais acontecem 100% localmente no teu computador, garantindo latência zero e total privacidade da sessão.
            </p>
          </Section>

          <Section
            id="deps"
            chapter="02"
            title="Configuração Inicial"
            description="Preparar o sistema para operação."
          >
            <ol className="flex flex-col gap-3 text-xs text-muted-foreground">
              <Step n={1}>
                No painel principal (Centro de Controlo), seleciona o teu <strong>Servidor</strong> no menu de seleção.
              </Step>
              <Step n={2}>
                Certifica-te de que o FiveM está aberto e o teu personagem já se encontra no local de início do trabalho de varredor.
              </Step>
              <Step n={3}>
                Clica em <span className="font-semibold text-foreground">Iniciar Agente</span> e segue as orientações no ecrã.
              </Step>
            </ol>
          </Section>

          <Section
            id="running"
            chapter="03"
            title="Executar o Agente"
            description="Como iniciar e monitorizar uma sessão autónoma."
          >
            <p className="text-xs leading-relaxed text-muted-foreground">
              Após clicares em <span className="font-semibold text-foreground">Começar Agora</span>, maximiza e foca a janela do FiveM nos primeiros 2 a 3 segundos. O agente assumirá o controlo suave dos movimentos.
            </p>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/20 p-3 mt-1">
              <Shortcut keys={["Q"]} label="Parar a qualquer momento no jogo" />
              <Separator orientation="vertical" className="h-4" />
              <Shortcut keys={["App"]} label="Botão 'Parar Agente' no painel" />
            </div>
          </Section>

          <Section
            id="gameplay"
            chapter="04"
            title="Configurações de Jogo"
            description="Requisitos no FiveM para a máxima precisão do bot."
          >
            <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
              <Bullet>
                <span className="font-semibold text-foreground">Câmara em Primeira Pessoa</span>: O jogo deve estar obrigatoriamente na perspetiva de primeira pessoa (First Person). O algoritmo analisa o campo de visão direto.
              </Bullet>
              <Bullet>
                <span className="font-semibold text-foreground">Posicionamento da Visão</span>: Mantém a câmara nivelada na horizontal ao arrancar. Não inicies com a visão apontada para o chão ou para o céu.
              </Bullet>
              <Bullet>
                <span className="font-semibold text-foreground">Ecrã Inteiro Exclusivo</span>: Configura o modo de ecrã em Ecrã Inteiro (Exclusive Fullscreen) nas opções de gráficos do FiveM.
              </Bullet>
            </ul>
          </Section>

          <Section
            id="safety"
            chapter="05"
            title="Segurança e Boas Práticas"
            description="Garantir o bom funcionamento do agente."
          >
            <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
              <Bullet>Não mexas fisicamente no rato nem no teclado enquanto o agente estiver a correr para evitar interferência nos movimentos.</Bullet>
              <Bullet>Não alteres nem desligues monitores secundários durante a sessão ativa.</Bullet>
              <Bullet>Se precisares de reassumir o controlo imediatamente, usa a tecla de paragem rápida <span className="font-mono font-bold text-foreground">Q</span> no jogo.</Bullet>
            </ul>
          </Section>

          <Card id="faq" className="overflow-hidden rounded-xl border border-border bg-card shadow-xs scroll-mt-6">
            <CardHeader className="border-b border-border p-4 sm:p-5">
              <CardTitle className="text-sm font-semibold">Perguntas Frequentes</CardTitle>
              <CardDescription className="text-xs">Esclarecimento das dúvidas mais comuns.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Accordion type="single" collapsible className="w-full">
                {faq.map((f, i) => (
                  <AccordionItem key={i} value={`item-${i}`} className="border-border px-5 last:border-b-0">
                    <AccordionTrigger className="text-xs font-medium hover:no-underline py-3.5">{f.q}</AccordionTrigger>
                    <AccordionContent className="text-xs leading-relaxed text-muted-foreground pb-4">{f.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Section({
  id,
  chapter,
  title,
  description,
  children,
}: {
  id: string
  chapter: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="flex flex-col gap-3 scroll-mt-6">
      <div className="flex flex-col gap-1 border-b border-border pb-3">
        <div className="flex items-center gap-2.5">
          <Badge variant="outline" className="font-mono text-[9px] uppercase tracking-wider font-medium">
            Cap. {chapter}
          </Badge>
          <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-center gap-2.5">
        <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-bold text-primary">
          {n}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Passo {n}</span>
      </div>
      <div className="ml-7 leading-relaxed">{children}</div>
    </li>
  )
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1">
        {keys.map((k) => (
          <Kbd key={k} className="text-xs font-mono">{k}</Kbd>
        ))}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-1.5 size-1.5 flex-shrink-0 rounded-full bg-primary" aria-hidden="true" />
      <span className="leading-relaxed">{children}</span>
    </li>
  )
}

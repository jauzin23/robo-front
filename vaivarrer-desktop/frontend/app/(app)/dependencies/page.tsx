"use client";

import Link from "next/link";
import { CheckCircle2, Monitor, ShieldCheck, Cpu, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function DependenciesPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Compatibilidade & Sistema"
        description="O VaiVarrer opera 100% nativo no Windows, sem necessidade de drivers adicionais."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-border/50 bg-secondary/5 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">Injeção Nativa</CardTitle>
            <ShieldCheck className="size-4 text-emerald-500" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="default" className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent text-[10px] uppercase font-mono">
                Ativo & Pronto
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Win32 SendInput nativo com scancodes DirectInput (zero drivers de terceiros).
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50 bg-secondary/5 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">Motor Neural</CardTitle>
            <Cpu className="size-4 text-emerald-500" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="default" className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent text-[10px] uppercase font-mono">
                100% em RAM
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Desencriptação AES-256-GCM em memória sem qualquer gravação no disco.
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50 bg-secondary/5 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">Tipo de Ecrã</CardTitle>
            <Monitor className="size-4 text-primary" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px] uppercase font-mono">
                Ecrã Inteiro Exclusivo
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Configura o FiveM em Ecrã Inteiro para evitar interferência do anti-cheat.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50 bg-background/50 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold">Tudo configurado</h3>
            <p className="text-xs text-muted-foreground">
              Não precisas de instalar nenhum driver adicional no computador.
            </p>
          </div>
          <Button asChild className="gap-2">
            <Link href="/">
              Ir para o Centro de Controlo
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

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
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">
          Compatibilidade e Sistema
        </h1>
        <p className="text-xs text-muted-foreground">
          O VaiVarrer opera 100% nativo no Windows, sem necessidade de drivers adicionais.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border border-border bg-card shadow-xs rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between p-5 pb-2">
            <CardTitle className="text-sm font-semibold">Operação Autónoma</CardTitle>
            <ShieldCheck className="size-4 text-emerald-500" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2 p-5 pt-0">
            <div>
              <Badge variant="default" className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent text-[10px] uppercase font-mono font-medium">
                Ativo e Pronto
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Execução direta e independente, sem instalação de controladores ou utilitários externos.
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between p-5 pb-2">
            <CardTitle className="text-sm font-semibold">Processamento Local</CardTitle>
            <Cpu className="size-4 text-emerald-500" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2 p-5 pt-0">
            <div>
              <Badge variant="default" className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent text-[10px] uppercase font-mono font-medium">
                Em Tempo Real
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Processamento instantâneo no teu computador, assegurando resposta imediata e privacidade.
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between p-5 pb-2">
            <CardTitle className="text-sm font-semibold">Tipo de Ecrã</CardTitle>
            <Monitor className="size-4 text-primary" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2 p-5 pt-0">
            <div>
              <Badge variant="outline" className="text-[10px] uppercase font-mono font-medium">
                Ecrã Inteiro
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Configura o FiveM em Ecrã Inteiro para assegurar o controlo estável da câmara e do rato.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border border-border bg-card shadow-xs rounded-xl">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-foreground">Tudo configurado e calibrado</h3>
            <p className="text-xs text-muted-foreground">
              O teu sistema está pronto para executar as sessões de automação.
            </p>
          </div>
          <Button asChild size="sm" className="gap-2 text-xs font-semibold">
            <Link href="/">
              Ir para o Centro de Controlo
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

"use client"

import { Check, Copy, KeyRound } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { PageHeader } from "@/components/page-header"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { 
  Tabs, 
  TabsContent, 
  TabsContents, 
  TabsList, 
  TabsTrigger 
} from "@/components/animate-ui/components/animate/tabs"
import { Skeleton } from "@/components/ui/skeleton"
import { clienteAtualizarPerfil, clienteMe, type ClientePerfil } from "@/lib/api"
import { EventsEmit } from "@/wailsjs/runtime/runtime"

export default function ProfilePage() {
  const [copied, setCopied] = useState(false)
  const [perfil, setPerfil] = useState<ClientePerfil | null>(null)
  const [loading, setLoading] = useState(true)
  const [username, setUsername] = useState("")
  const [pais, setPais] = useState("")
  const [fuso, setFuso] = useState("")

  useEffect(() => {
    void clienteMe()
      .then((me) => {
        setPerfil(me)
        setUsername(me.nome_utilizador)
        setPais(me.pais)
        setFuso(me.fuso_horario)
        setLoading(false)
      })
      .catch(() => {
        setLoading(false)
        toast.error("Não foi possível carregar o perfil")
      })
  }, [])

  const licenseLabel = useMemo(() => {
    if (!perfil?.chave) return "sem chave atribuída"
    return perfil.chave
  }, [perfil?.chave])

  function copyLicense() {
    navigator.clipboard.writeText(licenseLabel)
    setCopied(true)
    toast.success("Chave copiada para a área de transferência")
    setTimeout(() => setCopied(false), 1500)
  }

  async function saveProfile() {
    try {
      const updated = await clienteAtualizarPerfil({ 
        nome_utilizador: username,
        pais, 
        fuso_horario: fuso 
      })
      setPerfil((prev) => ({ ...(prev ?? updated), ...updated }))
      EventsEmit("profile-updated")
      toast.success("Alterações guardadas")
    } catch {
      toast.error("Falha ao guardar alterações")
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-8">
      <PageHeader
        title="A tua conta"
        description="Gere os teus dados pessoais, a chave de licença e a palavra-passe."
      />

      <Card>
        <CardHeader className="flex flex-row items-center gap-6 border-b border-border p-6">
          <Avatar className="h-20 w-20 border-4 border-background shadow-sm ring-1 ring-border">
            <AvatarFallback className="text-xl font-bold bg-secondary text-secondary-foreground">
              {perfil?.nome_utilizador?.substring(0, 2).toUpperCase() || "..."}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col gap-1">
            <CardTitle className="text-xl font-bold tracking-tight">
              {loading ? <Skeleton className="h-6 w-32" /> : perfil?.nome_utilizador}
            </CardTitle>
            <div className="font-mono text-xs text-muted-foreground">
              membro desde{" "}
              {loading ? (
                <Skeleton className="inline-block h-3 w-16" />
              ) : (
                perfil?.criado_em ? new Date(perfil.criado_em).toLocaleDateString("pt-PT") : "-"
              )}
            </div>
          </div>
        </CardHeader>
      </Card>

      <Tabs defaultValue="account">
        <TabsList>
          <TabsTrigger value="account">Conta</TabsTrigger>
          <TabsTrigger value="license">Licença</TabsTrigger>
        </TabsList>

        <TabsContents>
          <TabsContent value="account">
            <Card className="mt-6 shadow-none">
              <CardHeader className="border-b border-border">
                <CardTitle className="text-base font-semibold">Perfil público</CardTitle>
                <CardDescription>
                  Estas informações são utilizadas para personalizar a tua experiência.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="username">Nome de utilizador</FieldLabel>
                    <Input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="p.ex. João Silva"
                    />
                    <FieldDescription>O nome que aparecerá no teu painel.</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="country">País</FieldLabel>
                    <Select value={pais} onValueChange={setPais}>
                      <SelectTrigger id="country">
                        <SelectValue placeholder="Selecionar país" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Portugal">Portugal</SelectItem>
                        <SelectItem value="Brasil">Brasil</SelectItem>
                        <SelectItem value="Espanha">Espanha</SelectItem>
                        <SelectItem value="Reino Unido">Reino Unido</SelectItem>
                        <SelectItem value="Estados Unidos">Estados Unidos</SelectItem>
                        <SelectItem value="Outro">Outro</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="timezone">Fuso horário</FieldLabel>
                    <Select value={fuso} onValueChange={setFuso}>
                      <SelectTrigger id="timezone">
                        <SelectValue placeholder="Selecionar fuso horário" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Europe/Lisbon">Europe/Lisbon (WET)</SelectItem>
                        <SelectItem value="America/Sao_Paulo">America/Sao_Paulo (BRT)</SelectItem>
                        <SelectItem value="Europe/Madrid">Europe/Madrid (CET)</SelectItem>
                        <SelectItem value="Europe/London">Europe/London (GMT)</SelectItem>
                        <SelectItem value="America/New_York">America/New_York (EST)</SelectItem>
                        <SelectItem value="UTC">UTC</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </FieldGroup>
              </CardContent>
              <Separator />
              <div className="flex items-center justify-end gap-2 p-4">
                <Button variant="ghost" size="sm">
                  Cancelar
                </Button>
                <Button size="sm" onClick={saveProfile}>
                  Guardar alterações
                </Button>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="license">
            <Card className="mt-6 shadow-none">
              <CardHeader className="border-b border-border">
                <CardTitle className="text-base font-semibold">Chave de licença</CardTitle>
                <CardDescription>
                  Esta chave activa o VaiVarrer numa única máquina. Mantém-na privada.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-6 p-6">
                <Field>
                  <FieldLabel className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5" />
                    Chave activa
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupInput readOnly value={licenseLabel} className="font-mono text-sm" />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton size="sm" onClick={copyLicense}>
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? "Copiado" : "Copiar"}
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldDescription>
                    {perfil?.expira_em
                      ? `Expira em ${new Date(perfil.expira_em).toLocaleString("pt-PT")}`
                      : "Sem expiração (ou ainda sem chave atribuída)."}
                  </FieldDescription>
                </Field>

                <FieldSeparator />

                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-3">
                  <Stat label="Plano" value={perfil?.chave_tipo ?? "N/A"} />
                  <Stat label="Limite" value="1 máquina" />
                  <Stat
                    label="Renovação"
                    value={perfil?.expira_em ? new Date(perfil.expira_em).toLocaleDateString("pt-PT") : "N/A"}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </TabsContents>
      </Tabs>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 bg-card px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-sm font-medium">{value}</span>
    </div>
  )
}

function Row({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </div>
      <div>{action}</div>
    </div>
  )
}

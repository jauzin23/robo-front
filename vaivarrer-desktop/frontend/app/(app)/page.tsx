"use client"

import { useEffect, useState } from "react"
import { ActivityLog } from "@/components/control-center/activity-log"
import { StartControl } from "@/components/control-center/start-control"
import { clienteMe } from "@/lib/api"
import { LineShadowText } from "@/components/ui/line-shadow-text"
import { Skeleton } from "@/components/ui/skeleton"

export default function ControlCenterPage() {
  const [nome, setNome] = useState("")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void clienteMe()
      .then((me) => {
        setNome(me.nome_utilizador)
        setLoading(false)
      })
      .catch(() => {
        setLoading(false)
      })
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-col gap-1.5 pt-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex flex-wrap items-baseline gap-2">
          Bem-vindo,{" "}
          {loading ? (
            <Skeleton className="h-8 w-36 rounded-md inline-block" />
          ) : (
            <LineShadowText className="italic text-primary" shadowColor="currentColor">
              {nome || "Utilizador"}
            </LineShadowText>
          )}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Inicia o agente de automação e revê o histórico das tuas sessões ativas e concluídas.
        </p>
      </div>

      <StartControl />

      <ActivityLog />
    </div>
  )
}

"use client"

import { useEffect, useState } from "react"
import { ActivityLog } from "@/components/control-center/activity-log"
import { StartControl } from "@/components/control-center/start-control"
import { PageHeader } from "@/components/page-header"
import { clienteMe } from "@/lib/api"
import { AuroraText } from "@/components/ui/aurora-text"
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
    <div className="flex flex-col gap-8 px-6 py-8">
      <PageHeader
        title={
          <div className="flex items-center gap-2">
            <span>Bem-vindo,</span>
            {loading ? (
              <Skeleton className="h-9 w-48 rounded-lg" />
            ) : (
              <AuroraText>{nome || "Utilizador"}</AuroraText>
            )}
          </div>
        }
        description="Inicia o agente e revê o histórico das tuas sessões."
      />

      <StartControl />

      <ActivityLog />
    </div>
  )
}

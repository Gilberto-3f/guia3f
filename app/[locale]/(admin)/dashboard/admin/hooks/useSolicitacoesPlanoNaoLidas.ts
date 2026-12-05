'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import {
  idsSolicitacoesPlanoLidas,
  SOLICITACOES_PLANO_LIDAS_EVENT,
} from '@/lib/solicitacoesPlanoAdmLeitura'

/** Solicitações de plano em dinheiro ainda não lidas na gestão de assinaturas. */
export function useSolicitacoesPlanoNaoLidas(enabled = true) {
  const [naoLidas, setNaoLidas] = useState(0)

  const refetch = useCallback(async () => {
    if (!enabled) return
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const uid = session?.user?.id
      if (!uid) {
        setNaoLidas(0)
        return
      }

      const res = await fetch('/api/admin/assinaturas-empresa?aba=solicitacoes')
      const json = (await res.json()) as { ok?: boolean; items?: { id?: string }[] }
      if (!res.ok || !json.ok) return

      const lidas = idsSolicitacoesPlanoLidas(uid)
      const pendentes = (json.items ?? []).filter((item) => item.id && !lidas.has(String(item.id)))
      setNaoLidas(pendentes.length)
    } catch {
      // mantém o último valor
    }
  }, [enabled])

  useEffect(() => {
    void refetch()
    const onUpdate = () => void refetch()
    window.addEventListener(SOLICITACOES_PLANO_LIDAS_EVENT, onUpdate)

    const pollId = setInterval(() => {
      if (document.visibilityState === 'visible') void refetch()
    }, 60_000)

    return () => {
      window.removeEventListener(SOLICITACOES_PLANO_LIDAS_EVENT, onUpdate)
      clearInterval(pollId)
    }
  }, [refetch])

  return { naoLidas, refetch }
}

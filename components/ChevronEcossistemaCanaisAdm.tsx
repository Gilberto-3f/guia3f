'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { EcossistemaBloco } from '@/lib/ecossistemas'
import { supabase } from '@/lib/supabase'
import { mapaNaoLidasAdmPorEcossistema } from '@/lib/canaisAdminVisibilidade'
import { GUIA_CANAIS_BADGE_EVENT, notificarBadgeCanais } from '@/lib/canais-badge-events'
import { ativarRealtime } from '@/lib/realtimeOptIn'
import CanalNaoLidasBadge from '@/components/CanalNaoLidasBadge'

type Props = {
  lista: EcossistemaBloco[]
  ativo: EcossistemaBloco | null
  podeTrocar: boolean
  onChange: (id: string) => void
}

export default function ChevronEcossistemaCanaisAdm({ lista, ativo, podeTrocar, onChange }: Props) {
  const t = useTranslations('Guia')
  const [aberto, setAberto] = useState(false)
  const [naoLidasPorEco, setNaoLidasPorEco] = useState<Record<string, number>>({})
  const rootRef = useRef<HTMLDivElement>(null)

  const recarregarNaoLidas = useCallback(async () => {
    if (!podeTrocar) {
      setNaoLidasPorEco({})
      return
    }
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) {
      setNaoLidasPorEco({})
      return
    }
    const mapa = await mapaNaoLidasAdmPorEcossistema(supabase, uid)
    setNaoLidasPorEco(mapa)
  }, [podeTrocar])

  useEffect(() => {
    void recarregarNaoLidas()
    const onBadge = () => {
      void recarregarNaoLidas()
    }
    window.addEventListener(GUIA_CANAIS_BADGE_EVENT, onBadge)
    return () => window.removeEventListener(GUIA_CANAIS_BADGE_EVENT, onBadge)
  }, [recarregarNaoLidas])

  useEffect(() => {
    if (!podeTrocar) return
    const soltarRt = ativarRealtime()
    const ch = supabase
      .channel('chevron-ecossistema-canais-adm')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'ecossistema_mensagens' },
        () => {
          notificarBadgeCanais()
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'financeiro_avisos_adm_hub' },
        () => {
          notificarBadgeCanais()
        },
      )
      .subscribe()
    return () => {
      soltarRt()
      void supabase.removeChannel(ch)
    }
  }, [podeTrocar])

  useEffect(() => {
    if (!aberto) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [aberto])

  if (!ativo) return null

  const podeAbrir = podeTrocar && lista.length > 1

  return (
    <div ref={rootRef} className="relative mt-2 w-full">
      <button
        type="button"
        aria-label={t('ecoAria')}
        aria-expanded={podeAbrir ? aberto : undefined}
        aria-haspopup={podeAbrir ? 'listbox' : undefined}
        disabled={!podeAbrir}
        onClick={() => {
          if (podeAbrir) setAberto((v) => !v)
        }}
        className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold text-white sm:text-sm"
      >
        <span className="truncate">{ativo.nome}</span>
        {podeAbrir ? (
          <ChevronDown
            className={['h-3.5 w-3.5 shrink-0 transition-transform', aberto ? 'rotate-180' : ''].join(' ')}
            strokeWidth={2.5}
            aria-hidden
          />
        ) : null}
      </button>

      {aberto && podeAbrir ? (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-[60] mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg"
        >
          {lista.map((eco) => {
            const selected = eco.id === ativo.id
            const pendentes = selected ? 0 : (naoLidasPorEco[eco.id] ?? 0)
            return (
              <li key={eco.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(eco.id)
                    setAberto(false)
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-gray-50"
                >
                  <CanalNaoLidasBadge count={pendentes} />
                  <span className="min-w-0 flex-1 font-semibold text-gray-900">{eco.nome}</span>
                  <span className="shrink-0 text-[10px] font-bold uppercase text-[#0097b2]">
                    {eco.tipo === 'regiao' ? t('ecoTipoRegiao') : t('ecoTipoCidade')}
                  </span>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-[#00D443]" strokeWidth={2.5} /> : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

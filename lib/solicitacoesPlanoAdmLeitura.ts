import { supabase } from '@/lib/supabase'

export const SOLICITACOES_PLANO_LIDAS_EVENT = 'guia-adm-solicitacoes-plano-lidas'

function storageKey(uid: string) {
  return `guia-adm-solicitacoes-plano-lidas:${uid}`
}

export function idsSolicitacoesPlanoLidas(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey(uid))
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.map((id) => String(id)))
  } catch {
    return new Set()
  }
}

/** Marca as solicitações em dinheiro como lidas para este ADM e avisa os contadores. */
export async function marcarSolicitacoesPlanoLidas(ids: string[]) {
  if (typeof window === 'undefined' || ids.length === 0) return
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const uid = session?.user?.id
  if (!uid) return

  const vistas = idsSolicitacoesPlanoLidas(uid)
  for (const id of ids) vistas.add(id)
  localStorage.setItem(storageKey(uid), JSON.stringify([...vistas]))
  window.dispatchEvent(new Event(SOLICITACOES_PLANO_LIDAS_EVENT))
}

import type { SupabaseClient } from '@supabase/supabase-js'
import { nomeNormCanal } from '@/lib/rotulosCanaisAdministracao'
import {
  contarNaoLidasEcossistemaAdmPorConversas,
  listarConversasAbertasAdmEcossistema,
} from '@/lib/ecossistemaConversas'
import { filtrarCanaisDoBloco } from '@/lib/canaisEcossistema'
import { resolverIdBlocoCanaisAdm } from '@/lib/ecossistemaCanaisAdm'
import { adminPodeVerAvisosFinanceiroHub } from '@/lib/financeiroAvisosAdmHub'

/** Remetentes que geram notificação para o perfil admin (inbox Mensageiro ADM). */
export const ROLES_REMETENTE_NOTIFICAM_ADMIN = ['turista', 'profissional', 'empresa'] as const

export type CanalInboxAdm = {
  id: string
  nome?: string | null
  tipo_publico?: string | null
}

/** Canal BD `Mensageiro ECOSSISTEMA` (ou legado `Mensageiro ADM`) — inbox membro → equipe ADM. */
export function ehCanalInboxMensageiroAdm(c: {
  nome?: string | null
  tipo_publico?: string | null
}): boolean {
  if (c.tipo_publico !== 'admin') return false
  const n = nomeNormCanal(c.nome)
  return n === 'MENSAGEIRO ECOSSISTEMA' || n === 'MENSAGEIRO ADM'
}

export function ehCanalInboxEcossistemaAdm(c: {
  nome?: string | null
  tipo_publico?: string | null
}): boolean {
  if (c.tipo_publico !== 'admin') return false
  return nomeNormCanal(c.nome) === 'MENSAGEIRO ECOSSISTEMA'
}

/**
 * ID do canal inbox Mensageiro ADM (único canal que entra no contador da barra para admin).
 */
export async function obterIdCanalInboxMensageiroAdm(
  supabase: SupabaseClient,
  blocoId?: string | null,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('canais')
    .select('id, nome, tipo_publico, empresa_id, ecossistema_id')
    .eq('ativo', true)
    .eq('tipo_publico', 'admin')

  if (error) {
    console.error('obterIdCanalInboxMensageiroAdm:', error)
    return null
  }

  const alvo =
    blocoId != null && String(blocoId).trim() !== ''
      ? String(blocoId).trim()
      : await resolverIdBlocoCanaisAdm(supabase)
  const visiveis = filtrarCanaisDoBloco(data ?? [], alvo)
  const canal =
    visiveis.find((c) => nomeNormCanal(c.nome) === 'MENSAGEIRO ECOSSISTEMA') ??
    visiveis.find((c) => nomeNormCanal(c.nome) === 'MENSAGEIRO ADM')
  return canal?.id != null ? String(canal.id) : null
}

/**
 * Canais que entram na contagem de não lidas do admin: somente o inbox Mensageiro ADM.
 */
export async function obterIdsCanaisMensagensAdmin(supabase: SupabaseClient): Promise<Set<string>> {
  const id = await obterIdCanalInboxMensageiroAdm(supabase)
  return id ? new Set([id]) : new Set()
}

/**
 * Mensagens não lidas no inbox Mensageiro ADM (barra inferior / total admin).
 * Ignora mensagens de outros administradores e canais de broadcast.
 */
export async function contarMensagensNaoLidasInboxAdmin(
  supabase: SupabaseClient,
  adminUserId: string,
): Promise<number> {
  const inboxId = await obterIdCanalInboxMensageiroAdm(supabase)
  if (!inboxId || !adminUserId) return 0

  const { data: canalRow } = await supabase
    .from('canais')
    .select('nome, ecossistema_id')
    .eq('id', inboxId)
    .maybeSingle()
  const ecossistema = nomeNormCanal(canalRow?.nome ?? '') === 'MENSAGEIRO ECOSSISTEMA'

  const { data: leitura } = await supabase
    .from('canal_leitura_profissional')
    .select('visto_em')
    .eq('usuario_id', adminUserId)
    .eq('canal_id', inboxId)
    .maybeSingle()

  const visto = new Date(String(leitura?.visto_em ?? 0)).getTime()
  const vistoMs = Number.isNaN(visto) ? 0 : visto

  if (ecossistema) {
    const ecoInbox = canalRow?.ecossistema_id != null ? String(canalRow.ecossistema_id) : null
    const abertas = await listarConversasAbertasAdmEcossistema(supabase, { ecossistemaId: ecoInbox })
    const porConversa = await contarNaoLidasEcossistemaAdmPorConversas(supabase, adminUserId, abertas)
    return Object.values(porConversa).reduce((soma, n) => soma + n, 0)
  }

  const desde = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString()
  const { data: mensagens, error: msgErr } = await supabase
    .from('mensagens_canal')
    .select('remetente_id, created_at')
    .eq('canal_id', inboxId)
    .neq('remetente_id', adminUserId)
    .gte('created_at', desde)
    .limit(500)

  if (msgErr) {
    console.error('contarMensagensNaoLidasInboxAdmin:', msgErr)
    return 0
  }

  const rows = mensagens ?? []
  if (rows.length === 0) return 0

  const remetenteIds = [...new Set(rows.map((r) => String(r.remetente_id)).filter(Boolean))]
  const { data: usuarios } = await supabase.from('usuarios').select('id, role').in('id', remetenteIds)

  const rolesNotificam = new Set<string>(ROLES_REMETENTE_NOTIFICAM_ADMIN)
  const remetenteNotifica = new Set(
    (usuarios ?? [])
      .filter((u) => rolesNotificam.has(String(u.role ?? '')))
      .map((u) => String(u.id)),
  )

  let n = 0
  for (const row of rows) {
    const rid = row.remetente_id != null ? String(row.remetente_id) : ''
    if (!rid || !remetenteNotifica.has(rid)) continue

    const created = new Date(String(row.created_at ?? 0)).getTime()
    if (Number.isNaN(created)) continue
    if (created > vistoMs) n += 1
  }

  return n
}

/**
 * Badges por canal na lista admin: só o inbox pode ter contagem; demais ficam em 0.
 */
export async function contarNaoLidasPorCanalIdsAdmin(
  supabase: SupabaseClient,
  adminUserId: string,
  canalIds: string[],
): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  for (const id of canalIds) out[id] = 0
  if (!adminUserId || canalIds.length === 0) return out

  const inboxId = await obterIdCanalInboxMensageiroAdm(supabase)
  if (!inboxId || !canalIds.includes(inboxId)) return out

  const total = await contarMensagensNaoLidasInboxAdmin(supabase, adminUserId)
  out[inboxId] = total
  return out
}

/**
 * Não lidas do Mensageiro ECOSSISTEMA em todos os blocos (barra do ADM geral/financeiro).
 * A lista de canais continua contando só o bloco aberto em `contarMensagensNaoLidasInboxAdmin`.
 */
export async function contarMensagensNaoLidasInboxAdminTodosBlocos(
  supabase: SupabaseClient,
  adminUserId: string,
): Promise<number> {
  if (!adminUserId) return 0
  const abertas = await listarConversasAbertasAdmEcossistema(supabase)
  const porConversa = await contarNaoLidasEcossistemaAdmPorConversas(supabase, adminUserId, abertas)
  return Object.values(porConversa).reduce((soma, n) => soma + n, 0)
}

/**
 * Não lidas por ecossistema: mensageiro + avisos de plano/agendamento da empresa daquele bloco.
 * Usado no chevron (o bloco aberto não exibe o número).
 */
export async function mapaNaoLidasAdmPorEcossistema(
  supabase: SupabaseClient,
  adminUserId: string,
): Promise<Record<string, number>> {
  const mapa: Record<string, number> = {}
  if (!adminUserId) return mapa

  const abertas = await listarConversasAbertasAdmEcossistema(supabase)
  const porConversa = await contarNaoLidasEcossistemaAdmPorConversas(supabase, adminUserId, abertas)
  for (const c of abertas) {
    const eco = String(c.ecossistema_id ?? '').trim()
    const n = porConversa[c.id] ?? 0
    if (!eco || n <= 0) continue
    mapa[eco] = (mapa[eco] ?? 0) + n
  }

  const { data: adminRow } = await supabase
    .from('usuarios')
    .select('admin_level, admin_permissoes')
    .eq('id', adminUserId)
    .maybeSingle()
  if (!adminRow || !adminPodeVerAvisosFinanceiroHub(adminRow)) return mapa

  const { data: avisos } = await supabase
    .from('financeiro_avisos_adm_hub')
    .select('metadata, lido_por')
    .order('created_at', { ascending: false })
    .limit(50)

  const empresasDoAviso: string[] = []
  for (const a of avisos ?? []) {
    const lido = Array.isArray(a.lido_por) ? a.lido_por.map(String) : []
    if (lido.includes(adminUserId)) continue
    const meta =
      a.metadata && typeof a.metadata === 'object' && !Array.isArray(a.metadata)
        ? (a.metadata as Record<string, unknown>)
        : {}
    const emp = meta.empresa_id != null ? String(meta.empresa_id).trim() : ''
    if (emp) empresasDoAviso.push(emp)
  }
  if (empresasDoAviso.length === 0) return mapa

  const { data: vinculos } = await supabase
    .from('empresa_ecossistemas')
    .select('empresa_id, ecossistema_id')
    .in('empresa_id', [...new Set(empresasDoAviso)])

  const ecosPorEmpresa = new Map<string, string[]>()
  for (const v of vinculos ?? []) {
    const emp = v.empresa_id != null ? String(v.empresa_id) : ''
    const eco = v.ecossistema_id != null ? String(v.ecossistema_id).trim() : ''
    if (!emp || !eco) continue
    const arr = ecosPorEmpresa.get(emp) ?? []
    if (!arr.includes(eco)) arr.push(eco)
    ecosPorEmpresa.set(emp, arr)
  }

  for (const emp of empresasDoAviso) {
    for (const eco of ecosPorEmpresa.get(emp) ?? []) {
      mapa[eco] = (mapa[eco] ?? 0) + 1
    }
  }

  return mapa
}

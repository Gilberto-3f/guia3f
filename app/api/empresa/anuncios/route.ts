import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertUserSession } from '@/lib/apiUserSession'

async function usuarioDonoDaEmpresa(
  db: SupabaseClient,
  userId: string,
  empresaId: string,
): Promise<boolean> {
  const { data: emp } = await db.from('empresas').select('id, usuario_id').eq('id', empresaId).maybeSingle()
  if (!emp?.id) return false
  if (String(emp.usuario_id ?? '') === userId) return true

  const { data: prof } = await db
    .from('profissionais')
    .select('empresa_hospedagem_id, empresa_agencia_id, empresa_agencia_van_id')
    .eq('usuario_id', userId)
    .maybeSingle()
  if (!prof) return false
  return [prof.empresa_hospedagem_id, prof.empresa_agencia_id, prof.empresa_agencia_van_id].some(
    (id) => id != null && String(id) === empresaId,
  )
}

/** Lista os anúncios da empresa, inclusive os já finalizados (aba Histórico). */
export async function GET(req: Request) {
  try {
    const session = await assertUserSession()
    if (!session.ok) return session.error

    const empresaId = new URL(req.url).searchParams.get('empresa_id')?.trim() ?? ''
    if (!empresaId) {
      return NextResponse.json({ error: 'empresa_id é obrigatório.' }, { status: 400 })
    }

    const dono = await usuarioDonoDaEmpresa(session.supabase, session.userId, empresaId)
    if (!dono) {
      return NextResponse.json({ error: 'Sem acesso a esta empresa.' }, { status: 403 })
    }

    const { data, error } = await session.supabase
      .from('anuncios')
      .select(
        'id, tipo, localizacao, imagem_url, link_url, periodo_inicio, periodo_fim, impressoes_contratadas, impressoes_exibidas, cliques, status, created_at',
      )
      .eq('empresa_id', empresaId)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ anuncios: data ?? [] })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro interno'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

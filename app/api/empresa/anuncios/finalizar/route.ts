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

/** Arquiva o anúncio da home (status inativo) para a empresa publicar outro. */
export async function POST(req: Request) {
  try {
    const session = await assertUserSession()
    if (!session.ok) return session.error

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const anuncioId = String(body.anuncio_id ?? '').trim()
    if (!anuncioId) {
      return NextResponse.json({ error: 'anuncio_id é obrigatório.' }, { status: 400 })
    }

    const { data: anuncio, error: lerErr } = await session.supabase
      .from('anuncios')
      .select('id, empresa_id, tipo, status')
      .eq('id', anuncioId)
      .maybeSingle()
    if (lerErr) {
      return NextResponse.json({ error: lerErr.message }, { status: 400 })
    }
    if (!anuncio?.id || anuncio.empresa_id == null) {
      return NextResponse.json({ error: 'Anúncio não encontrado.' }, { status: 404 })
    }

    const empresaId = String(anuncio.empresa_id)
    const dono = await usuarioDonoDaEmpresa(session.supabase, session.userId, empresaId)
    if (!dono) {
      return NextResponse.json({ error: 'Anúncio não pertence a esta conta.' }, { status: 403 })
    }
    if (String(anuncio.tipo ?? '') !== 'home') {
      return NextResponse.json({ error: 'Este anúncio não pode ser finalizado por aqui.' }, { status: 400 })
    }
    if (String(anuncio.status ?? '') !== 'ativo') {
      return NextResponse.json({ ok: true, jaFinalizado: true })
    }

    const { data: atualizados, error: upErr } = await session.supabase
      .from('anuncios')
      .update({ status: 'inativo' })
      .eq('id', anuncioId)
      .eq('empresa_id', empresaId)
      .eq('status', 'ativo')
      .select('id')
    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 400 })
    }
    if (!atualizados || atualizados.length === 0) {
      return NextResponse.json({ error: 'Este anúncio não está ativo ou já foi finalizado.' }, { status: 409 })
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro interno'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

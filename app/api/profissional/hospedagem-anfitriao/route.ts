import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabaseAdmin'
import { CATEGORIA_EMPRESA_HOSPEDAGEM_ANFITRIAO } from '@/lib/anfitriaoDualMode'
import { categoriasIncluemAnfitriao } from '@/lib/anfitriaoDualMode'
import { assertUserSession } from '@/lib/apiUserSession'
import { primeiraCidadeAtuacao } from '@/lib/ecoCanaisPorCidade'
import { gravarVinculosEcossistema } from '@/lib/ecossistemas'

const usernameRegex = /^[a-z0-9._]{3,20}$/

export async function POST(req: NextRequest) {
  try {
    const session = await assertUserSession()
    if (!session.ok) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
    const userId = session.userId

    const admin = createSupabaseAdmin()
    const body = await req.json()
    const nomeFantasia = String(body.nomeFantasia ?? '').trim()
    const nomeUsuario = String(body.nomeUsuario ?? '')
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
    const endereco = String(body.endereco ?? '').trim()
    const bairro = String(body.bairro ?? '').trim()
    const whatsapp = String(body.whatsapp ?? '').trim()
    const descricaoCurta = String(body.descricaoCurta ?? '').trim()

    if (!nomeFantasia || !usernameRegex.test(nomeUsuario) || !endereco || !whatsapp) {
      return NextResponse.json({ error: 'invalid_fields' }, { status: 400 })
    }

    const { data: prof } = await admin
      .from('profissionais')
      .select('id, categorias, empresa_hospedagem_id, cidade_atuacao')
      .eq('usuario_id', userId)
      .maybeSingle()

    if (!prof?.id) {
      return NextResponse.json({ error: 'not_professional' }, { status: 403 })
    }

    const cats = Array.isArray(prof.categorias) ? prof.categorias.filter((c): c is string => typeof c === 'string') : []
    if (!categoriasIncluemAnfitriao(cats)) {
      return NextResponse.json({ error: 'not_anfitriao' }, { status: 403 })
    }

    const cidade = primeiraCidadeAtuacao(prof.cidade_atuacao)
    if (!cidade) {
      return NextResponse.json({ error: 'cidade_ausente' }, { status: 400 })
    }

    if (prof.empresa_hospedagem_id) {
      return NextResponse.json({ error: 'already_registered' }, { status: 409 })
    }

    const { data: uCheck } = await admin.from('turistas').select('id').eq('nome_usuario', nomeUsuario).limit(1)
    const { data: pCheck } = await admin.from('profissionais').select('id').eq('nome_usuario', nomeUsuario).limit(1)
    const { data: eCheck } = await admin.from('empresas').select('id').eq('nome_usuario', nomeUsuario).limit(1)
    if ((uCheck?.length ?? 0) + (pCheck?.length ?? 0) + (eCheck?.length ?? 0) > 0) {
      return NextResponse.json({ error: 'username_taken' }, { status: 409 })
    }

    const { data: empresa, error: empErr } = await admin
      .from('empresas')
      .insert({
        usuario_id: userId,
        profissional_vinculado_id: String(prof.id),
        somente_anfitriao: true,
        nome_fantasia: nomeFantasia,
        nome_usuario: nomeUsuario,
        categoria: CATEGORIA_EMPRESA_HOSPEDAGEM_ANFITRIAO,
        cidade,
        endereco,
        bairro: bairro || null,
        whatsapp,
        descricao_curta: descricaoCurta || null,
        plano: 'gratuito',
        status: 'aguardando_aprovacao',
      })
      .select('id')
      .single()

    if (empErr || !empresa?.id) {
      return NextResponse.json({ error: empErr?.message ?? 'insert_failed' }, { status: 500 })
    }

    const empresaId = String(empresa.id)

    const { data: vinculos } = await admin
      .from('profissional_ecossistemas')
      .select('ecossistema_id')
      .eq('profissional_id', String(prof.id))
    const ecoIds = [
      ...new Set(
        (vinculos ?? [])
          .map((v) => (v.ecossistema_id != null ? String(v.ecossistema_id).trim() : ''))
          .filter(Boolean),
      ),
    ]
    if (ecoIds.length > 0) {
      const vinculoEco = await gravarVinculosEcossistema(admin, 'empresa', empresaId, ecoIds)
      if (!vinculoEco.ok && !vinculoEco.skipped) {
        await admin.from('empresas').delete().eq('id', empresaId)
        return NextResponse.json({ error: vinculoEco.error ?? 'eco_link_failed' }, { status: 500 })
      }
    }

    const { error: linkErr } = await admin
      .from('profissionais')
      .update({ empresa_hospedagem_id: empresaId })
      .eq('id', prof.id)

    if (linkErr) {
      await admin.from('empresas').delete().eq('id', empresaId)
      return NextResponse.json({ error: linkErr.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, empresaId })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'server_error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

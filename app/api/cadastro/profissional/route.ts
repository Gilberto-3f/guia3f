import { NextRequest, NextResponse } from 'next/server'
import {
  createAuthUserForCadastro,
  upsertUsuarioCadastro,
} from '@/lib/cadastroCreateAuthUser'
import { normalizarIdiomasGuia } from '@/lib/idiomasGuia'
import { createSupabaseAdmin } from '@/lib/supabaseAdmin'
import { cidadePertenceAoBloco } from '@/lib/ecossistemaFiltro'
import {
  blocosDisponiveisHome,
  categoriaGanhaPlacaVermelha,
  categoriasCadastroDoBloco,
  gravarVinculosEcossistema,
  listarEcossistemasDb,
  type EcossistemaBloco,
} from '@/lib/ecossistemas'

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/
const usernameRegex = /^[a-z0-9._]{3,20}$/

type CadastroProfissionalBody = {
  email?: unknown
  password?: unknown
  nomeCompleto?: unknown
  nomeUsuario?: unknown
  whatsapp?: unknown
  categoria?: unknown
  cidadeAtuacao?: unknown
  ecossistemaId?: unknown
  aceitePoliticas?: unknown
  idiomas?: unknown
}

export async function POST(req: NextRequest) {
  try {
    const admin = createSupabaseAdmin()
    const body = (await req.json().catch(() => ({}))) as CadastroProfissionalBody

    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const nomeCompleto = String(body.nomeCompleto ?? '').trim()
    const nomeUsuario = String(body.nomeUsuario ?? '').trim().toLowerCase().replace(/^@+/, '')
    const whatsapp = String(body.whatsapp ?? '').trim()
    const categoria = String(body.categoria ?? '').trim()
    const cidadeInformada = String(body.cidadeAtuacao ?? '').trim()
    const ecossistemaId = String(body.ecossistemaId ?? '').trim()

    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: 'invalid_email' }, { status: 400 })
    }
    if (!senhaRegex.test(password)) {
      return NextResponse.json({ error: 'invalid_password' }, { status: 400 })
    }
    if (!nomeCompleto) {
      return NextResponse.json({ error: 'invalid_name' }, { status: 400 })
    }
    if (!usernameRegex.test(nomeUsuario)) {
      return NextResponse.json({ error: 'invalid_username' }, { status: 400 })
    }
    if (!whatsapp) {
      return NextResponse.json({ error: 'invalid_whatsapp' }, { status: 400 })
    }
    if (!categoria) {
      return NextResponse.json({ error: 'invalid_category' }, { status: 400 })
    }
    if (!ecossistemaId) {
      return NextResponse.json({ error: 'invalid_ecosystem' }, { status: 400 })
    }
    if (body.aceitePoliticas !== true) {
      return NextResponse.json({ error: 'policies' }, { status: 400 })
    }

    let blocoCadastro: EcossistemaBloco | null = null
    try {
      const blocos = await listarEcossistemasDb(admin)
      const visiveis = blocosDisponiveisHome(blocos)
      const pool = visiveis.length > 0 ? visiveis : blocos
      blocoCadastro = pool.find((b) => b.id === ecossistemaId) ?? null
    } catch {
      blocoCadastro = null
    }
    if (!blocoCadastro) {
      return NextResponse.json({ error: 'invalid_ecosystem' }, { status: 400 })
    }

    const cidadeDoEco =
      blocoCadastro.tipo === 'cidade'
        ? String(blocoCadastro.cidades[0]?.chave || blocoCadastro.cidades[0]?.label || '').trim()
        : ''
    const cidadeRaw = blocoCadastro.tipo === 'regiao' ? cidadeInformada : cidadeDoEco
    if (!cidadeRaw || (blocoCadastro.tipo === 'regiao' && !cidadePertenceAoBloco(cidadeRaw, blocoCadastro))) {
      return NextResponse.json({ error: 'invalid_city' }, { status: 400 })
    }
    const atuacaoEscopo = blocoCadastro.tipo === 'regiao' ? 'regiao' : 'cidade'
    const categoriasOk = categoriasCadastroDoBloco(blocoCadastro) as string[]
    if (!categoriasOk.includes(categoria)) {
      return NextResponse.json({ error: 'invalid_category' }, { status: 400 })
    }

    const { data: uCheck } = await admin
      .from('turistas')
      .select('id')
      .eq('nome_usuario', nomeUsuario)
      .limit(1)
    const { data: pCheck } = await admin
      .from('profissionais')
      .select('id')
      .eq('nome_usuario', nomeUsuario)
      .limit(1)
    const { data: eCheck } = await admin.from('empresas').select('id').eq('nome_usuario', nomeUsuario).limit(1)
    if ((uCheck?.length ?? 0) + (pCheck?.length ?? 0) + (eCheck?.length ?? 0) > 0) {
      return NextResponse.json({ error: 'username_taken' }, { status: 409 })
    }

    const authResult = await createAuthUserForCadastro(admin, {
      email,
      password,
      role: 'profissional',
    })
    if (!authResult.ok) {
      if (authResult.kind === 'email_exists') {
        return NextResponse.json({ error: 'email_exists' }, { status: 409 })
      }
      if (authResult.kind === 'auth_database_error') {
        console.error('[cadastro/profissional] createUser:', authResult.error)
        return NextResponse.json({ error: 'auth_database_error' }, { status: 503 })
      }
      return NextResponse.json({ error: authResult.error }, { status: 400 })
    }

    const userId = authResult.user.id

    const { error: usuarioErr } = await upsertUsuarioCadastro(admin, {
      id: userId,
      email,
      role: 'profissional',
    })
    if (usuarioErr) {
      try {
        await admin.auth.admin.deleteUser(userId)
      } catch {
        /* ignore */
      }
      return NextResponse.json({ error: usuarioErr }, { status: 500 })
    }

    const placaVermelha = categoriaGanhaPlacaVermelha(categoria, blocoCadastro)
    const cidadeAtuacao = [cidadeRaw]
    const idiomas =
      categoria === 'Guia' ? normalizarIdiomasGuia(body.idiomas) : []

    const payload: Record<string, unknown> = {
      usuario_id: userId,
      nome_completo: nomeCompleto,
      nome_usuario: nomeUsuario,
      telefone: whatsapp,
      categorias: [categoria],
      placa_vermelha: placaVermelha,
      cidade_atuacao: cidadeAtuacao,
      status: 'pendente',
    }
    if (idiomas.length > 0) {
      payload.idiomas = idiomas
    }
    payload.atuacao_escopo = atuacaoEscopo

    let ins = await admin.from('profissionais').insert(payload)
    if (ins.error && ins.error.message.toLowerCase().includes('telefone')) {
      const { telefone: _t, ...rest } = payload
      ins = await admin.from('profissionais').insert(rest)
    }
    if (ins.error && ins.error.message.toLowerCase().includes('cidade_atuacao')) {
      const { cidade_atuacao: _c, ...rest } = payload
      ins = await admin.from('profissionais').insert(rest)
    }
    if (ins.error && ins.error.message.toLowerCase().includes('status')) {
      const { status: _s, ...rest } = payload
      ins = await admin.from('profissionais').insert(rest)
    }
    if (ins.error && ins.error.message.toLowerCase().includes('idiomas')) {
      const { idiomas: _i, ...rest } = payload
      ins = await admin.from('profissionais').insert(rest)
    }
    if (ins.error && ins.error.message.toLowerCase().includes('atuacao_escopo')) {
      const { atuacao_escopo: _a, ...rest } = payload
      ins = await admin.from('profissionais').insert(rest)
    }

    if (ins.error) {
      try {
        await admin.auth.admin.deleteUser(userId)
      } catch {
        /* ignore */
      }
      return NextResponse.json({ error: ins.error.message }, { status: 500 })
    }

    const { data: prof } = await admin
      .from('profissionais')
      .select('id')
      .eq('usuario_id', userId)
      .maybeSingle()
    if (prof?.id) {
      const vinculo = await gravarVinculosEcossistema(admin, 'profissional', String(prof.id), [
        blocoCadastro.id,
      ])
      if (!vinculo.ok) {
        console.error('[cadastro/profissional] vinculos', vinculo.error)
      }
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'erro'
    if (msg.includes('SUPABASE_SERVICE_ROLE_KEY') || msg.includes('em falta')) {
      return NextResponse.json({ error: 'server_config' }, { status: 503 })
    }
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

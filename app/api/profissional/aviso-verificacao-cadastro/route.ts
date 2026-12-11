import { NextResponse } from 'next/server'
import { assertUserSession } from '@/lib/apiUserSession'
import { enviarAvisoVerificacaoCadastroProfissionalMensageiroEco } from '@/lib/mensageiroAdm'

/** Profissional enviou documentos: avisa ADM no Mensageiro ECOSSISTEMA da cidade dele. */
export async function POST() {
  try {
    const session = await assertUserSession()
    if (!session.ok) return session.error

    const res = await enviarAvisoVerificacaoCadastroProfissionalMensageiroEco(session.supabase, {
      usuarioId: session.userId,
    })

    if (!res.ok) {
      return NextResponse.json({ error: res.error ?? 'Não foi possível avisar o ADM.' }, { status: 400 })
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro interno'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

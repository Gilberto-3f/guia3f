'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { ativarRealtime } from '@/lib/realtimeOptIn'
import { pickAutorDisplay, fetchFotoPerfilUsuario } from '@/lib/feed-autor'
import { fetchVerificadoPorUsuarioIds, contaVerificadaDocumentacao } from '@/lib/contaVerificada'
import AbasAtividades from '@/components/atividades/AbasAtividades'
import { FeedSocialEmbedded } from '@/app/[locale]/(app-shell)/feed/page'
import AtividadeCurtidas from '@/components/atividades/AtividadeCurtidas'
import AtividadeCurtiuComentario from '@/components/atividades/AtividadeCurtiuComentario'
import AtividadeCurtiuPost from '@/components/atividades/AtividadeCurtiuPost'
import AtividadeCurtiuVerificacaoProfissional from '@/components/atividades/AtividadeCurtiuVerificacaoProfissional'
import AtividadeCurtiuRepost from '@/components/atividades/AtividadeCurtiuRepost'
import AtividadeCurtiuAvaliacao from '@/components/atividades/AtividadeCurtiuAvaliacao'
import AtividadeCurtiuStory from '@/components/atividades/AtividadeCurtiuStory'
import AtividadeRepostouStory from '@/components/atividades/AtividadeRepostouStory'
import AtividadeRepostouPost from '@/components/atividades/AtividadeRepostouPost'
import AtividadeComentario from '@/components/atividades/AtividadeComentario'
import AtividadeComentouAvaliacao from '@/components/atividades/AtividadeComentouAvaliacao'
import AtividadeSeguidor from '@/components/atividades/AtividadeSeguidor'
import AtividadeAvaliacao from '@/components/atividades/AtividadeAvaliacao'
import AtividadeCatalogo from '@/components/atividades/AtividadeCatalogo'
import StoryViewer from '@/components/StoryViewer'
import AvatarImage from '@/components/AvatarImage'
import {
  atividadeVisivelNaMinhaContaEmpresa,
  atividadeVisivelNaMinhaContaPessoal,
  atividadeVisivelMinhaContaModoAnfitriao,
  atividadeVisivelMinhaContaModoHospedagem,
  atividadeInboundMinhaContaEhDoUsuario,
  atividadeVisivelNaAbaSeguindo,
  chaveAtividadeSeguidor,
  chaveAtividadeCurtiuPost,
  postCanonicoId,
  postMetaCanonico,
  atividadeRepostStoryVisivel,
  storyIdDeAtividadeRepost,
  agruparAtividadesCurtidasPost,
  filtrarAtividadesAposDescurtir,
  urlFotoPost,
  normalizarUrlFotoPost,
  atividadeCurtiuStoryVisivel,
  atividadeAgrupadaTemUi,
  coletarStoryIdsAtividades,
  storyIdDeAtividadeCurtiu,
  resolverConteudoUrlStoryAtividade,
  resolverDonoPostAtividade,
  postMetaEhConteudoEmpresa,
  empresaInteratorIdDeAtividade,
  enriquecerAtividadesEmpresaInterator,
  postEhCatalogoProdutos,
  postEhCatalogoCardapio,
  postEhCatalogoServicos,
  postEhCatalogoAtrativos,
  postEhCatalogoAcomodacoes,
  produtosSnapCatalogoPost,
  empresaIdCatalogoPost,
} from '@/lib/atividades-feed'
import { buscarPerfisPorIds, getPerfilHref } from '@/lib/perfil-utils'
import { formatarDataAtividades } from '@/lib/formatarDataPublicacao'
import { useModoApresentacao } from '@/context/ModoApresentacaoContext'
import { useEcossistemaAtivo } from '@/context/EcossistemaAtivoContext'
import { podeVerConteudoEmpresaPreviewApp } from '@/lib/modoApresentacaoVisibilidade'
import { GUIA_ATIVIDADES_BADGE_EVENT, GUIA_ATIVIDADES_RELOAD_EVENT, zerarBadgeAtividadesMinhaConta } from '@/lib/atividades-events'
import { resolverUsernameOriginalRepostStory, normalizarUsernameAtividade } from '@/lib/formatarTextoRepostStory'
import { fetchSeguidosRedeEEmpresasAtividades, fetchUsuarioIdsGestoresAnfitriaoGuia } from '@/lib/feedSeguidosEmpresasFavoritas'
import { useAnfitriaoModo } from '@/context/AnfitriaoModoContext'
import { useGuiaModo } from '@/context/GuiaModoContext'
import { useVanModo } from '@/context/VanModoContext'
import { profissionalOperaComoEmpresaHospedagem } from '@/lib/anfitriaoDualMode'
import { profissionalOperaComoEmpresaAgencia } from '@/lib/guiaDualMode'
import { profissionalOperaComoEmpresaAgenciaVan } from '@/lib/vanDualMode'
import { propsInteractor, propsDonor, propsAtor, propsDono, propsSeguidor, propsSeguido, propsReposter, propsOriginal } from '@/components/atividades/atividadeHandleProps'
import UsuarioHandleVerificado from '@/components/UsuarioHandleVerificado'
import AtividadeMarcouEmpresaFoto from '@/components/atividades/AtividadeMarcouEmpresaFoto'

const LS_AMIGOS_VISTO = 'guia3f_atividades_amigos_visto_em'

/** Interações por pedido; “Mais atividades…” carrega outro bloco (aba Amigos). */
const ATIVIDADES_LIMITE_PAGINA = 50
/** Minha conta: só as últimas N por tempo; sem janela 48h nem “carregar mais”. */
const ATIVIDADES_LIMITE_MINHA_CONTA = ATIVIDADES_LIMITE_PAGINA

/** TESTE: janela 48h na aba Amigos desligada. Reativar: `const lim = new Date(Date.now() - 48*60*60*1000).toISOString()` + `.gte('created_at', lim)` nas duas queries Amigos. */

function logDiagAmigos(
  etapa: string,
  payload: {
    uid?: string
    seguindo?: string[]
    res?: unknown
    amigosLen?: number
  }
) {
  if (process.env.NODE_ENV !== 'development') return
  const res = payload.res as { data?: unknown; error?: { message?: string } | null; status?: number } | undefined
  // eslint-disable-next-line no-console
  console.log(`[Atividades][Amigos][diag] ${etapa}`, {
    uid: payload.uid,
    seguindo: payload.seguindo,
    seguindoLen: payload.seguindo?.length,
    amigosLen: payload.amigosLen,
    dataIsArray: Array.isArray(res?.data),
    dataLen: Array.isArray(res?.data) ? res.data.length : undefined,
    error: res?.error ?? null,
    status: res?.status,
  })
}

type AtividadeRow = {
  id: string
  usuario_id: string
  /** Quem realizou a ação (alinha à coluna `autor_id` em `public.atividades`). */
  autor_id: string
  tipo: string
  alvo_id: string
  alvo_tipo: string
  dados_extras: Record<string, unknown> | null
  lida: boolean
  created_at: string
}

function mergeAtividadesPorId(anteriores: AtividadeRow[], novas: AtividadeRow[]): AtividadeRow[] {
  const vistos = new Set(anteriores.map((r) => r.id))
  const out = [...anteriores]
  for (const r of novas) {
    if (!vistos.has(r.id)) {
      vistos.add(r.id)
      out.push(r)
    }
  }
  return out
}

type PerfilMap = Record<string, ReturnType<typeof pickAutorDisplay>>
type EmpresaAvaliacaoMap = Record<string, { nome: string; username: string; foto_url: string | null; verificado: boolean }>
type ProfissionalPerfilMap = Record<string, { username: string; foto_url: string | null }>

type StoryViewerState = {
  id: string
  tipo: string
  conteudo_url: string
  texto_sobreposto: {
    texto?: string | null
    posicao_x?: number
    posicao_y?: number
    link_posicao_x?: number
    link_posicao_y?: number
    fundo_fit?: 'contain' | 'cover'
    fundo_scale?: number
    fundo_pan_x_pct?: number
    fundo_pan_y_pct?: number
    texto_scale?: number
  } | null
  link: string | null
  duracao_segundos: number | null
  autorUsuarioId: string | null
  curtidas?: unknown
  visualizado_por?: unknown
  marcacoes?: unknown
  repost_story_id?: string | null
  created_at?: string | null
}

type StoryRowSelect = {
  id: unknown
  conteudo_url?: unknown
  texto_sobreposto?: unknown
  link?: unknown
  tipo?: unknown
  duracao_segundos?: unknown
  autor_id?: unknown
  curtidas?: unknown
  visualizado_por?: unknown
  marcacoes?: unknown
  repost_story_id?: unknown
  created_at?: unknown
}

function mapStoryRowToViewerState(data: StoryRowSelect | null): StoryViewerState | null {
  if (!data) return null
  const id = String(data.id ?? '').trim()
  const url = String(data.conteudo_url ?? '').trim()
  const autorId = String(data.autor_id ?? '').trim()
  if (!id || !url || !autorId) return null
  const ts = data.texto_sobreposto
  const textoParsed =
    ts && typeof ts === 'object' && !Array.isArray(ts) ? (ts as StoryViewerState['texto_sobreposto']) : null
  return {
    id,
    tipo: data.tipo != null ? String(data.tipo) : 'foto',
    conteudo_url: url,
    texto_sobreposto: textoParsed,
    link: data.link != null ? String(data.link) : null,
    duracao_segundos: data.duracao_segundos != null ? Number(data.duracao_segundos) : null,
    autorUsuarioId: autorId,
    curtidas: data.curtidas ?? null,
    visualizado_por: data.visualizado_por ?? null,
    marcacoes: data.marcacoes ?? null,
    repost_story_id: data.repost_story_id != null ? String(data.repost_story_id) : null,
    created_at: data.created_at != null ? String(data.created_at) : null,
  }
}

/** Uma entrada por UUID em `atividades`, antes de enriquecer — evita merges bloqueados por `!m[uid]`. */
function placeholderPerfil(uid: string): ReturnType<typeof pickAutorDisplay> {
  return {
    nome: 'Usuário',
    username: 'usuario',
    foto_perfil_url: null,
    usuario_id: uid,
    empresa_id: '',
    role: 'user',
    verificado: false,
  }
}

const USUARIOS_SELECT = `
  id,
  email,
  role,
  username
`

export default function AtividadesPage() {
  const router = useRouter()
  const { modoAtivo, perfilSimulado, contextoEmpresaId } = useModoApresentacao()
  const { ativo: ecoAtivo, carregou: ecoCarregou } = useEcossistemaAtivo()
  const ecoId = ecoAtivo?.id ?? null
  const {
    ehAnfitriao,
    modoEfetivo,
    empresaHospedagemId,
    empresaHospedagemLiberada,
    varianteUi: varianteAnfitriao,
    dadosProntos: anfitriaoDadosProntos,
  } = useAnfitriaoModo()
  const {
    ehGuia,
    modoEfetivo: modoGuiaEfetivo,
    empresaAgenciaId,
    empresaAgenciaLiberada,
    varianteUi: varianteGuia,
    dadosProntos: guiaDadosProntos,
  } = useGuiaModo()
  const {
    ehVan,
    modoEfetivo: modoVanEfetivo,
    empresaAgenciaVanId,
    empresaAgenciaVanLiberada,
    varianteUi: varianteVan,
    dadosProntos: vanDadosProntos,
  } = useVanModo()
  const recarregarSeqRef = useRef(0)
  const [aba, setAba] = useState<'amigos' | 'minha'>('amigos')
  /** Só a conta com papel empresa (não o profissional em modo empresa). */
  const [abaEmpresa, setAbaEmpresa] = useState<'atividades' | 'feed'>('atividades')
  const [termoBusca, setTermoBusca] = useState('')
  const [resultadosBusca, setResultadosBusca] = useState<
    Array<{
      usuario_id: string
      empresa_id: string | null
      username: string | null
      nome: string | null
      foto_url: string | null
      tipo: 'turista' | 'profissional' | 'empresa'
    }>
  >([])
  const [buscando, setBuscando] = useState(false)
  const [erroBusca, setErroBusca] = useState<string | null>(null)
  const [pesquisaAberta, setPesquisaAberta] = useState(false)
  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const swipeRef = useRef<{
    startX: number
    startY: number
    lastX: number
    lastY: number
    pointerDown: boolean
  }>({ startX: 0, startY: 0, lastX: 0, lastY: 0, pointerDown: false })
  const termoBuscaRef = useRef('')
  const latestRequestId = useRef(0)
  const [meuId, setMeuId] = useState<string | null>(null)
  const [meuEmail, setMeuEmail] = useState<string | null>(null)
  const [meuRole, setMeuRole] = useState<string | null>(null)
  /** Nome da empresa logada (aba Atividades — linhas `avaliou` e texto da página). */
  const [minhaEmpresaAtividades, setMinhaEmpresaAtividades] = useState<{ id: string; nome: string } | null>(null)
  const [empresaAvaliacaoMap, setEmpresaAvaliacaoMap] = useState<EmpresaAvaliacaoMap>({})
  const [profissionalPerfilMap, setProfissionalPerfilMap] = useState<ProfissionalPerfilMap>({})
  const [carregando, setCarregando] = useState(true)
  const [listaAmigos, setListaAmigos] = useState<AtividadeRow[]>([])
  const [listaMinha, setListaMinha] = useState<AtividadeRow[]>([])
  const [offsetAmigos, setOffsetAmigos] = useState(0)
  const [offsetMinha, setOffsetMinha] = useState(0)
  const [temMaisAmigos, setTemMaisAmigos] = useState(false)
  const [temMaisMinha, setTemMaisMinha] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  /** Erro na query da aba Amigos (RLS, rede, etc.); só diagnóstico/UX mínima. */
  const [erroAmigos, setErroAmigos] = useState<string | null>(null)
  const seguindoRef = useRef<string[]>([])
  const seguindoRedeRef = useRef<string[]>([])
  const gestoresAnfitriaoRef = useRef<Set<string>>(new Set())
  const offsetAmigosRef = useRef(0)
  const temMaisAmigosRef = useRef(false)
  const carregandoMaisRef = useRef(false)
  const abaRef = useRef(aba)

  useEffect(() => {
    abaRef.current = aba
  }, [aba])
  useEffect(() => {
    offsetAmigosRef.current = offsetAmigos
  }, [offsetAmigos])
  useEffect(() => {
    temMaisAmigosRef.current = temMaisAmigos
  }, [temMaisAmigos])
  /* Não sincronizar carregandoMaisRef via useEffect — race com setState pode deixar o ref em true e bloquear o load more. */

  const [perfilMap, setPerfilMap] = useState<PerfilMap>({})
  const [postMetaMap, setPostMetaMap] = useState<
    Record<
      string,
      {
        id: string
        tipo: string | null
        texto: string | null
        conteudo_url: string | null
        foto_url: string | null
        post_original_id: string | null
        avaliacao_meta: unknown
        autor_id: string
        autor_tipo: string | null
        empresa_id: string | null
      }
    >
  >({})
  const [storyModal, setStoryModal] = useState<StoryViewerState | null>(null)
  const [seguidoEmpresaMap, setSeguidoEmpresaMap] = useState<Record<string, string>>({})
  const [qtdSeguindo, setQtdSeguindo] = useState(0)
  /** Apenas perfis seguidos em rede (sem empresas do guia) — mensagem vazia da aba Seguindo. */
  const [qtdSeguindoRede, setQtdSeguindoRede] = useState(0)
  /** Reposts de story ainda ativos no carrossel (expira_em > agora). */
  const [storiesRepostAtivos, setStoriesRepostAtivos] = useState<Set<string>>(() => new Set())
  const [storiesRepostAtivosPronto, setStoriesRepostAtivosPronto] = useState(false)
  const [storyMetaMap, setStoryMetaMap] = useState<
    Record<
      string,
      {
        conteudo_url: string | null
        autor_tipo?: string | null
        autor_id?: string | null
        empresa_id?: string | null
      }
    >
  >({})

  const operaComoEmpresaHospedagem = useMemo(
    () =>
      profissionalOperaComoEmpresaHospedagem(
        meuRole,
        ehAnfitriao,
        modoEfetivo,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      ) ||
      profissionalOperaComoEmpresaAgencia(
        meuRole,
        ehGuia,
        modoGuiaEfetivo,
        empresaAgenciaId,
        empresaAgenciaLiberada,
      ) ||
      profissionalOperaComoEmpresaAgenciaVan(
        meuRole,
        ehVan,
        modoVanEfetivo,
        empresaAgenciaVanId,
        empresaAgenciaVanLiberada,
      ),
    [
      meuRole,
      ehAnfitriao,
      modoEfetivo,
      empresaHospedagemId,
      empresaHospedagemLiberada,
      ehGuia,
      modoGuiaEfetivo,
      empresaAgenciaId,
      empresaAgenciaLiberada,
      ehVan,
      modoVanEfetivo,
      empresaAgenciaVanId,
      empresaAgenciaVanLiberada,
    ],
  )

  /** Empresa real, agência ou hospedagem: só aba Minha Conta (sem Seguindo). */
  const somenteMinhaContaEmpresa = useMemo(
    () =>
      meuRole === 'empresa' ||
      operaComoEmpresaHospedagem ||
      varianteGuia === 'empresa' ||
      varianteAnfitriao === 'empresa' ||
      varianteVan === 'empresa',
    [meuRole, operaComoEmpresaHospedagem, varianteGuia, varianteAnfitriao, varianteVan],
  )

  /**
   * Allowlist de empresa_id do conteúdo alvo (modo agência/hospedagem).
   * null = conta empresa real (sem filtro por id).
   * [] ou ids = só conteúdo da(s) empresa(s) do modo ativo.
   */
  const empresaIdsMinhaContaModo = useMemo((): string[] | null => {
    if (!somenteMinhaContaEmpresa) return null
    if (meuRole === 'empresa') return null
    const ids: string[] = []
    if (
      profissionalOperaComoEmpresaAgencia(
        meuRole,
        ehGuia,
        modoGuiaEfetivo,
        empresaAgenciaId,
        empresaAgenciaLiberada,
      ) &&
      empresaAgenciaId
    ) {
      ids.push(String(empresaAgenciaId).trim())
    }
    if (
      profissionalOperaComoEmpresaAgenciaVan(
        meuRole,
        ehVan,
        modoVanEfetivo,
        empresaAgenciaVanId,
        empresaAgenciaVanLiberada,
      ) &&
      empresaAgenciaVanId
    ) {
      ids.push(String(empresaAgenciaVanId).trim())
    }
    if (
      profissionalOperaComoEmpresaHospedagem(
        meuRole,
        ehAnfitriao,
        modoEfetivo,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      ) &&
      empresaHospedagemId
    ) {
      ids.push(String(empresaHospedagemId).trim())
    }
    return ids.filter(Boolean)
  }, [
    somenteMinhaContaEmpresa,
    meuRole,
    ehGuia,
    modoGuiaEfetivo,
    empresaAgenciaId,
    empresaAgenciaLiberada,
    ehVan,
    modoVanEfetivo,
    empresaAgenciaVanId,
    empresaAgenciaVanLiberada,
    ehAnfitriao,
    modoEfetivo,
    empresaHospedagemId,
    empresaHospedagemLiberada,
  ])

  /** Dual mode (guia/anfitrião/van) já hidratou — evita carregar feed profissional e sobrescrever depois. */
  const dualModoPronto =
    (!ehGuia || guiaDadosProntos) &&
    (!ehAnfitriao || anfitriaoDadosProntos) &&
    (!ehVan || vanDadosProntos)

  const carregarStoriesMeta = useCallback(async (rows: AtividadeRow[], opcoes?: { merge?: boolean }) => {
    const merge = Boolean(opcoes?.merge)
    const ids = coletarStoryIdsAtividades(rows)
    if (ids.length === 0) {
      if (!merge) setStoryMetaMap({})
      return {} as Record<
        string,
        {
          conteudo_url: string | null
          autor_tipo?: string | null
          autor_id?: string | null
          empresa_id?: string | null
        }
      >
    }

    // Schema real: stories NÃO tem empresa_id (só autor_id/autor_tipo).
    // Não selecionar empresa_id — evita 42703 no Postgres a cada carga de Atividades.
    const { data, error } = await supabase
      .from('stories')
      .select('id, conteudo_url, autor_tipo, autor_id')
      .in('id', ids)

    if (error) {
      console.error('[Atividades] stories meta:', error)
      if (!merge) setStoryMetaMap({})
      return {}
    }

    const chunk: Record<
      string,
      {
        conteudo_url: string | null
        autor_tipo?: string | null
        autor_id?: string | null
        empresa_id?: string | null
      }
    > = {}
    for (const row of data ?? []) {
      const rec = row as {
        id: string
        conteudo_url?: string | null
        autor_tipo?: string | null
        autor_id?: string | null
      }
      const id = String(rec.id ?? '').trim()
      if (!id) continue
      const url =
        rec.conteudo_url != null && String(rec.conteudo_url).trim() !== ''
          ? String(rec.conteudo_url)
          : null
      chunk[id] = {
        conteudo_url: url,
        autor_tipo: rec.autor_tipo != null ? String(rec.autor_tipo) : null,
        autor_id: rec.autor_id != null ? String(rec.autor_id) : null,
      }
    }

    // Resolve empresa_id via gestor (empresas.usuario_id = stories.autor_id).
    const autorIds = [
      ...new Set(
        Object.values(chunk)
          .map((m) => (m.autor_id != null ? String(m.autor_id).trim() : ''))
          .filter(Boolean),
      ),
    ]
    if (autorIds.length > 0) {
      const { data: emps, error: empErr } = await supabase
        .from('empresas')
        .select('id, usuario_id')
        .in('usuario_id', autorIds)
      if (!empErr && emps) {
        const byUid = new Map<string, string>()
        for (const raw of emps) {
          const e = raw as { id?: unknown; usuario_id?: unknown }
          const uid = e.usuario_id != null ? String(e.usuario_id).trim() : ''
          const eid = e.id != null ? String(e.id).trim() : ''
          if (uid && eid && !byUid.has(uid)) byUid.set(uid, eid)
        }
        for (const sid of Object.keys(chunk)) {
          const meta = chunk[sid]
          if (String(meta?.autor_tipo ?? '').toLowerCase() !== 'empresa') continue
          const uid = meta?.autor_id != null ? String(meta.autor_id).trim() : ''
          const eid = uid ? byUid.get(uid) : undefined
          if (eid) chunk[sid] = { ...chunk[sid], empresa_id: eid }
        }
      }
    }

    if (merge) {
      setStoryMetaMap((prev) => ({ ...prev, ...chunk }))
    } else {
      setStoryMetaMap(chunk)
    }
    return chunk
  }, [])

  const carregarStoriesRepostAtivos = useCallback(async (rows: AtividadeRow[], opcoes?: { merge?: boolean }) => {
    const merge = Boolean(opcoes?.merge)
    const ids = [
      ...new Set(
        rows.flatMap((r) => {
          if (r.tipo === 'repostou_story') {
            const id = storyIdDeAtividadeRepost(r)
            return id ? [id] : []
          }
          if (r.tipo === 'curtiu_story') {
            const id = String(r.alvo_id ?? '').trim()
            return id ? [id] : []
          }
          return []
        }),
      ),
    ]
    if (ids.length === 0) {
      if (!merge) setStoriesRepostAtivos(new Set())
      setStoriesRepostAtivosPronto(true)
      return
    }
    const { data, error } = await supabase
      .from('stories')
      .select('id')
      .in('id', ids)
      .gt('expira_em', new Date().toISOString())
    if (error) {
      console.error('[Atividades] stories repost ativos:', error)
      if (!merge) setStoriesRepostAtivos(new Set())
      setStoriesRepostAtivosPronto(true)
      return
    }
    const novos = new Set((data ?? []).map((r) => String((r as { id: string }).id).trim().toLowerCase()))
    if (merge) {
      setStoriesRepostAtivos((prev) => new Set([...prev, ...novos]))
    } else {
      setStoriesRepostAtivos(novos)
    }
    setStoriesRepostAtivosPronto(true)
  }, [])

  const buscarUsuarios = useCallback(async (termo: string) => {
    const requestId = ++latestRequestId.current
    const termoLimpo = termo
      .trim()
      .replace(/^@+/, '')
      .replace(/[%_,()]/g, '')

    if (!termoLimpo || termoLimpo.length < 2) {
      setResultadosBusca([])
      setBuscando(false)
      setErroBusca(null)
      return
    }

    setBuscando(true)
    setErroBusca(null)
    const cols = 'usuario_id, empresa_id, username, nome, foto_url, tipo'
    const pattern = `%${termoLimpo}%`
    try {
      /** Duas queries `.ilike` evitam falhas de parsing/encoding do `.or()` na URL do PostgREST. */
      const [porUsername, porNome] = await Promise.all([
        supabase.from('perfis_para_busca').select(cols).ilike('username', pattern).limit(15),
        supabase.from('perfis_para_busca').select(cols).ilike('nome', pattern).limit(15),
      ])

      if (requestId !== latestRequestId.current) return

      const err = porUsername.error || porNome.error
      if (err) throw err

      const map = new Map<string, (typeof resultadosBusca)[number]>()
      for (const row of [...(porUsername.data ?? []), ...(porNome.data ?? [])]) {
        const r = row as (typeof resultadosBusca)[number]
        const id = String(r.usuario_id ?? '')
        if (id && !map.has(id)) map.set(id, r)
      }
      const merged = [...map.values()].slice(0, 15)
      setResultadosBusca(merged)
    } catch (error) {
      if (requestId !== latestRequestId.current) return
      console.error('Erro na busca:', error)
      setResultadosBusca([])
      setErroBusca('Não foi possível carregar os resultados. Tente de novo.')
    } finally {
      if (requestId === latestRequestId.current) setBuscando(false)
    }
  }, [])

  // Debounce (300ms) + anti-race por requestId.
  useEffect(() => {
    const t = termoBusca
    if (!t.trim() || t.trim().replace(/^@+/, '').length < 2) {
      latestRequestId.current += 1
      setBuscando(false)
      setResultadosBusca([])
      setErroBusca(null)
      return
    }
    setBuscando(true)
    const id = window.setTimeout(() => {
      void buscarUsuarios(t)
    }, 300)
    return () => window.clearTimeout(id)
  }, [buscarUsuarios, termoBusca])

  useEffect(() => {
    termoBuscaRef.current = termoBusca
  }, [termoBusca])

  const fecharPesquisa = useCallback(() => {
    setPesquisaAberta(false)
    setTermoBusca('')
    setResultadosBusca([])
    setBuscando(false)
    setErroBusca(null)
    latestRequestId.current += 1
    inputRef.current?.blur()
  }, [])

  // Fechar dropdown ao clicar fora (desktop + mobile).
  useEffect(() => {
    const handler = (event: MouseEvent | TouchEvent) => {
      const node = dropdownRef.current
      if (!node) return
      const target = event.target as Node | null
      if (target && !node.contains(target)) {
        setResultadosBusca([])
        setErroBusca(null)
        if (!termoBuscaRef.current.trim()) {
          setPesquisaAberta(false)
        }
      }
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('touchstart', handler, { passive: true })
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('touchstart', handler)
    }
  }, [])

  const handleSelectUser = useCallback(
    (user: (typeof resultadosBusca)[number]) => {
      const destino = user.tipo === 'empresa' && user.empresa_id ? `/empresa/${user.empresa_id}` : `/perfil/${user.usuario_id}`
      router.push(destino)
      setTermoBusca('')
      setResultadosBusca([])
      setErroBusca(null)
      setPesquisaAberta(false)
    },
    [router]
  )

  const coletarIdsPerfis = useCallback((rows: AtividadeRow[]) => {
    const ids = new Set<string>()
    for (const r of rows) {
      ids.add(r.autor_id)
      ids.add(r.usuario_id)
      const ex = r.dados_extras
      if (ex && typeof ex === 'object') {
        const seguidor = ex.seguidor_id
        const seguido = ex.seguido_id
        const autorExtra = ex.autor_id
        const autorOriginalId = ex.autor_original_id
        if (typeof seguidor === 'string') ids.add(seguidor)
        if (typeof seguido === 'string') ids.add(seguido)
        if (typeof autorExtra === 'string') ids.add(autorExtra)
        if (typeof autorOriginalId === 'string') ids.add(autorOriginalId)
      }
    }
    return [...ids]
  }, [])

  const hrefUsuario = useCallback(
    (uid: string) => {
      const p = perfilMap[uid]
      return getPerfilHref({
        usuario_id: uid,
        role: p?.role,
        tipo: p?.role,
        empresa_id: p?.empresa_id || seguidoEmpresaMap[uid] || null,
      })
    },
    [perfilMap, seguidoEmpresaMap]
  )

  const propsDonorDeCurtida = useCallback(
    (opts: {
      usuario_dono_id: string
      empresa_dono_id?: string | null
      donor_tipo?: 'empresa' | 'usuario'
    }) => {
      if (opts.donor_tipo === 'empresa' && opts.empresa_dono_id) {
        const emp = empresaAvaliacaoMap[opts.empresa_dono_id]
        const username = emp?.username
          ? normalizarUsernameAtividade(emp.username)
          : 'empresa'
        return {
          donorUsername: username,
          hrefDonor: `/empresa/${opts.empresa_dono_id}`,
          donorVerificado: emp?.verificado ?? false,
          donorVerificadoTipo: 'empresa' as const,
        }
      }
      const uid = opts.usuario_dono_id
      const prof = profissionalPerfilMap[uid]
      const donor = perfilMap[uid]
      const empIdPerfil =
        (donor?.empresa_id != null && String(donor.empresa_id).trim() !== '' ? String(donor.empresa_id) : null) ||
        seguidoEmpresaMap[uid] ||
        null
      if (String(donor?.role ?? '').toLowerCase() === 'empresa' && empIdPerfil) {
        const emp = empresaAvaliacaoMap[empIdPerfil]
        const username = emp?.username
          ? normalizarUsernameAtividade(emp.username)
          : donor?.username
            ? normalizarUsernameAtividade(donor.username)
            : 'empresa'
        return {
          donorUsername: username,
          hrefDonor: `/empresa/${empIdPerfil}`,
          donorVerificado: emp?.verificado ?? Boolean(donor?.verificado),
          donorVerificadoTipo: 'empresa' as const,
        }
      }
      return {
        donorUsername: prof?.username || donor?.username || 'usuario',
        hrefDonor: `/perfil/${uid}`,
        donorVerificado: Boolean(donor?.verificado),
        donorVerificadoTipo:
          String(donor?.role ?? '').toLowerCase() === 'empresa' ? ('empresa' as const) : ('profissional' as const),
      }
    },
    [empresaAvaliacaoMap, perfilMap, profissionalPerfilMap, seguidoEmpresaMap]
  )

  const resolverPerfilInteractor = useCallback(
    (row: Pick<AtividadeRow, 'autor_id' | 'dados_extras'>) => {
      const empId = empresaInteratorIdDeAtividade(row)
      if (empId) {
        const emp = empresaAvaliacaoMap[empId]
        const username = emp?.username ? normalizarUsernameAtividade(emp.username) : 'empresa'
        return {
          username,
          nome: emp?.nome ?? username,
          foto_perfil_url: emp?.foto_url ?? null,
          role: 'empresa',
          empresa_id: empId,
          verificado: emp?.verificado ?? false,
        }
      }
      return perfilMap[row.autor_id]
    },
    [empresaAvaliacaoMap, perfilMap]
  )

  const hrefPerfilInteractor = useCallback(
    (row: Pick<AtividadeRow, 'autor_id' | 'dados_extras'>) => {
      const empId = empresaInteratorIdDeAtividade(row)
      if (empId) return `/empresa/${empId}`
      return hrefUsuario(row.autor_id)
    },
    [hrefUsuario]
  )

  const carregarStoryPorId = useCallback(async (storyId: string) => {
    const id = String(storyId ?? '').trim()
    if (!id) return
    const { data, error } = await supabase
      .from('stories')
      .select('id, conteudo_url, texto_sobreposto, link, tipo, duracao_segundos, autor_id, curtidas, visualizado_por, marcacoes, repost_story_id, created_at')
      .eq('id', id)
      .maybeSingle()
    if (error) {
      console.error('[Atividades] carregar story:', error)
      return
    }
    const mapped = mapStoryRowToViewerState(data as StoryRowSelect | null)
    if (!mapped) {
      console.warn('[Atividades] story inválido:', id)
      return
    }
    setStoryModal(mapped)
  }, [])

  const carregarPerfis = useCallback(
    async (rows: AtividadeRow[], opcoes?: { merge?: boolean }) => {
      const merge = Boolean(opcoes?.merge)
      const ids = coletarIdsPerfis(rows)
      if (ids.length === 0) {
        if (!merge) {
          setPerfilMap({})
          setSeguidoEmpresaMap({})
          setProfissionalPerfilMap({})
        }
        return
      }

      const m: PerfilMap = {}
      for (const id of ids) {
        m[id] = placeholderPerfil(id)
      }

      const { data: dataUsuarios, error: errUsuarios } = await supabase.from('usuarios').select(USUARIOS_SELECT).in('id', ids)
      if (errUsuarios) {
        console.warn('Atividades usuarios:', errUsuarios.message)
      }
      if (dataUsuarios) {
        for (const u of dataUsuarios) {
          const row = u as unknown as Record<string, unknown>
          const id = row.id != null ? String(row.id) : ''
          if (id) m[id] = pickAutorDisplay(u)
        }
      }

      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.log('[Atividades] perfil ids:', ids.length, ids.slice(0, 8))
      }

      /** Enriquecer com `perfis_para_busca` (@username, nome, foto) — evita fallback “usuario” do embed quando RLS falha. */
      const preferTipo = new Map<string, string | null>()
      for (const id of ids) {
        const role = m[id]?.role
        preferTipo.set(id, role != null && role !== '' ? String(role) : null)
      }
      const { data: previewEmpRows } = await supabase
        .from('empresas')
        .select('id')
        .in('usuario_id', ids)
        .eq('somente_modo_apresentacao', true)
      const previewEmpresaIdSet = new Set(
        (previewEmpRows ?? []).map((r) => String((r as { id: string }).id)).filter(Boolean)
      )

      const perfisBusca = await buscarPerfisPorIds(supabase, ids, preferTipo)
      for (const pb of perfisBusca) {
        const uid = String(pb.usuario_id ?? '')
        if (!uid) continue
        const cur = m[uid] ?? placeholderPerfil(uid)
        const uName = (pb.username ?? '').trim()
        const nome = (pb.nome ?? '').trim()
        const tipo = String(pb.tipo ?? '').toLowerCase()
        const empId = pb.empresa_id != null && String(pb.empresa_id).trim() !== '' ? String(pb.empresa_id) : null
        const permitirEmpresaPreview =
          podeVerConteudoEmpresaPreviewApp(meuEmail, modoAtivo) &&
          Boolean(
            meuId &&
              uid === meuId &&
              meuRole === 'admin' &&
              perfilSimulado?.tipo === 'empresa' &&
              contextoEmpresaId
          ) &&
          tipo === 'empresa'

        const podeAplicarEmpresa = tipo === 'empresa' ? permitirEmpresaPreview : true

        /** Sem permissão de preview: nunca misturar nome/foto/username da empresa demo (`perfis_para_busca`). */
        if (tipo === 'empresa' && empId && previewEmpresaIdSet.has(empId) && !podeVerConteudoEmpresaPreviewApp(meuEmail, modoAtivo)) {
          continue
        }

        m[uid] = {
          ...cur,
          username: uName || cur.username,
          nome: nome || cur.nome,
          foto_perfil_url:
            pb.foto_url != null && String(pb.foto_url).trim() !== '' ? String(pb.foto_url) : cur.foto_perfil_url,
          ...(tipo && podeAplicarEmpresa ? { role: tipo } : {}),
          ...(tipo === 'empresa' && empId && podeAplicarEmpresa ? { empresa_id: empId } : {}),
        }
      }

      /** Fallback à rede social: `turistas` / `profissionais` / `empresas` (campos públicos) quando embed em `usuarios` ou view falha. */
      const [
        { data: rowsTur, error: errTur },
        { data: rowsProf, error: errProf },
        { data: rowsEmp, error: errEmp },
      ] = await Promise.all([
        supabase.from('turistas').select('usuario_id, nome_usuario, foto_perfil_url, foto_url').in('usuario_id', ids),
        supabase.from('profissionais').select('usuario_id, nome_usuario, foto_perfil_url, foto_url').in('usuario_id', ids),
        supabase.from('empresas').select('id, usuario_id, nome_usuario, foto_url, somente_modo_apresentacao').in('usuario_id', ids),
      ])
      if (errTur) console.warn('Atividades turistas:', errTur.message)
      if (errProf) console.warn('Atividades profissionais:', errProf.message)
      if (errEmp) console.warn('Atividades empresas:', errEmp.message)

      const turBy = new Map<string, { nome_usuario?: string | null; foto_perfil_url?: string | null; foto_url?: string | null }>()
      const profBy = new Map<string, { nome_usuario?: string | null; foto_perfil_url?: string | null; foto_url?: string | null }>()
      for (const t of rowsTur ?? []) {
        const u = t as { usuario_id: string; nome_usuario?: string | null; foto_perfil_url?: string | null; foto_url?: string | null }
        if (u.usuario_id) turBy.set(String(u.usuario_id), u)
      }
      for (const p of rowsProf ?? []) {
        const u = p as { usuario_id: string; nome_usuario?: string | null; foto_perfil_url?: string | null; foto_url?: string | null }
        if (u.usuario_id) profBy.set(String(u.usuario_id), u)
      }
      const empBy = new Map<
        string,
        { id: string; nome_usuario?: string | null; foto_url?: string | null }
      >()
      for (const e of rowsEmp ?? []) {
        const u = e as {
          id: string
          usuario_id: string
          nome_usuario?: string | null
          foto_url?: string | null
          somente_modo_apresentacao?: boolean | null
        }
        if (!u.usuario_id) continue
        if (!podeVerConteudoEmpresaPreviewApp(meuEmail, modoAtivo) && u.somente_modo_apresentacao === true) continue
        empBy.set(String(u.usuario_id), {
          id: String(u.id),
          nome_usuario: u.nome_usuario,
          foto_url: u.foto_url,
        })
      }

      const pickFoto = (row: {
        foto_perfil_url?: string | null
        foto_url?: string | null
      }) => {
        const a = row.foto_perfil_url != null && String(row.foto_perfil_url).trim() !== '' ? String(row.foto_perfil_url) : null
        const b = row.foto_url != null && String(row.foto_url).trim() !== '' ? String(row.foto_url) : null
        return a ?? b
      }

      for (const uid of ids) {
        if (!m[uid]) m[uid] = placeholderPerfil(uid)
        const cur = m[uid]
        const role = String(cur.role ?? '').toLowerCase()
        const tur = turBy.get(uid)
        const prof = profBy.get(uid)
        const emp = empBy.get(uid)

        if (role === 'empresa' && emp) {
          /** Com modo inativo, `empBy` já exclui preview; se ainda assim não houver `emp`, cai nos ramos turista/admin abaixo. */
          const nu = emp.nome_usuario != null && String(emp.nome_usuario).trim() !== '' ? String(emp.nome_usuario).trim() : null
          const fp = emp.foto_url != null && String(emp.foto_url).trim() !== '' ? String(emp.foto_url) : null
          m[uid] = {
            ...cur,
            role: 'empresa',
            empresa_id: cur.empresa_id || emp.id,
            ...(nu ? { username: nu } : {}),
            ...(fp ? { foto_perfil_url: fp } : {}),
          }
          continue
        }

        if (role === 'profissional' && prof) {
          const nu =
            prof.nome_usuario != null && String(prof.nome_usuario).trim() !== ''
              ? String(prof.nome_usuario).trim()
              : null
          const fp = pickFoto(prof)
          if (nu || fp) {
            m[uid] = {
              ...m[uid],
              ...(nu ? { username: nu } : {}),
              ...(fp ? { foto_perfil_url: fp } : {}),
            }
          }
          continue
        }
        if (role === 'turista' && tur) {
          const nu =
            tur.nome_usuario != null && String(tur.nome_usuario).trim() !== '' ? String(tur.nome_usuario).trim() : null
          const fp = pickFoto(tur)
          if (nu || fp) {
            m[uid] = {
              ...m[uid],
              ...(nu ? { username: nu } : {}),
              ...(fp ? { foto_perfil_url: fp } : {}),
            }
          }
          continue
        }
        if (role === 'admin') {
          const un =
            (prof?.nome_usuario != null && String(prof.nome_usuario).trim() !== '' ? String(prof.nome_usuario).trim() : null) ??
            (tur?.nome_usuario != null && String(tur.nome_usuario).trim() !== '' ? String(tur.nome_usuario).trim() : null)
          const fp = (prof && pickFoto(prof)) || (tur && pickFoto(tur))
          if (un || fp) {
            m[uid] = {
              ...m[uid],
              ...(un ? { username: un } : {}),
              ...(fp ? { foto_perfil_url: fp } : {}),
            }
          }
          continue
        }
        if (prof?.nome_usuario != null && String(prof.nome_usuario).trim() !== '') {
          const fp = pickFoto(prof)
          m[uid] = {
            ...m[uid],
            username: String(prof.nome_usuario).trim(),
            ...(fp ? { foto_perfil_url: fp } : {}),
          }
        } else if (tur?.nome_usuario != null && String(tur.nome_usuario).trim() !== '') {
          const fp = pickFoto(tur)
          m[uid] = {
            ...m[uid],
            username: String(tur.nome_usuario).trim(),
            ...(fp ? { foto_perfil_url: fp } : {}),
          }
        }
      }

      await Promise.all(
        ids.map(async (uid) => {
          const cur = m[uid]
          if (!cur) return
          const fp = cur.foto_perfil_url != null ? String(cur.foto_perfil_url).trim() : ''
          const precisaFoto = fp === '' || fp.includes('avatar-default')
          if (!precisaFoto) return
          const foto = await fetchFotoPerfilUsuario(supabase, uid)
          if (foto != null && foto.trim() !== '') {
            m[uid] = { ...m[uid], foto_perfil_url: foto }
          }
        })
      )

      const verificadoMap = await fetchVerificadoPorUsuarioIds(supabase, ids)
      for (const id of ids) {
        if (m[id]) {
          m[id] = { ...m[id], verificado: Boolean(verificadoMap.get(id)) }
        }
      }

      if (process.env.NODE_ENV === 'development') {
        const amostra = ids.slice(0, 5).map((id) => ({
          id: `${id.slice(0, 8)}…`,
          username: m[id]?.username,
          temFoto: Boolean(m[id]?.foto_perfil_url),
        }))
        // eslint-disable-next-line no-console
        console.log('[Atividades] perfilMap amostra:', amostra)
      }

      const profExtras: ProfissionalPerfilMap = {}
      for (const [uid, prof] of profBy) {
        const nu =
          prof.nome_usuario != null && String(prof.nome_usuario).trim() !== ''
            ? String(prof.nome_usuario).trim()
            : ''
        if (nu) {
          profExtras[uid] = {
            username: normalizarUsernameAtividade(nu),
            foto_url: pickFoto(prof),
          }
        }
      }
      if (merge) {
        setProfissionalPerfilMap((prev) => ({ ...prev, ...profExtras }))
      } else {
        setProfissionalPerfilMap(profExtras)
      }

      const empresaUsuarioIds = ids.filter((id) => String(m[id]?.role ?? '').toLowerCase() === 'empresa')
      let sm: Record<string, string> = {}
      if (empresaUsuarioIds.length > 0) {
        /** Ignorar empresas só modo apresentação para o mapa gestor → empresa, exceto ADM demo com modo ativo. */
        let qEmpSeguido = supabase
          .from('empresas')
          .select('id, usuario_id, somente_modo_apresentacao')
          .in('usuario_id', empresaUsuarioIds)
        if (!podeVerConteudoEmpresaPreviewApp(meuEmail, modoAtivo)) {
          qEmpSeguido = qEmpSeguido.not('somente_modo_apresentacao', 'eq', true)
        }
        const { data: emps } = await qEmpSeguido
        for (const e of emps ?? []) {
          const rec = e as { id: string; usuario_id: string }
          const uid = String(rec.usuario_id)
          if (uid && !sm[uid]) sm[uid] = String(rec.id)
          if (uid && m[uid] && !m[uid].empresa_id) {
            m[uid] = { ...m[uid], role: 'empresa', empresa_id: String(rec.id) }
          }
        }
      }

      if (merge) {
        setPerfilMap((prev) => ({ ...prev, ...m }))
        if (Object.keys(sm).length > 0) {
          setSeguidoEmpresaMap((prev) => ({ ...prev, ...sm }))
        }
      } else {
        setPerfilMap(m)
        setSeguidoEmpresaMap(sm)
      }
    },
    [coletarIdsPerfis, meuId, meuEmail, meuRole, modoAtivo, perfilSimulado?.tipo, contextoEmpresaId]
  )

  const carregarPostsMeta = useCallback(async (postIds: string[], opcoes?: { merge?: boolean }) => {
    const merge = Boolean(opcoes?.merge)
    const uniq = [...new Set(postIds)].filter(Boolean)
    if (uniq.length === 0) {
      if (!merge) setPostMetaMap({})
      return {} as Record<
        string,
        {
          id: string
          tipo: string | null
          texto: string | null
          conteudo_url: string | null
          foto_url: string | null
          post_original_id: string | null
          avaliacao_meta: unknown
          autor_id: string
          autor_tipo: string | null
          empresa_id: string | null
        }
      >
    }
    const sel =
      'id, tipo, texto, conteudo_url, foto_url, post_original_id, avaliacao_meta, autor_id, autor_tipo, empresa_id'

    const mergeRows = (
      acc: Record<
        string,
        {
          id: string
          tipo: string | null
          texto: string | null
          conteudo_url: string | null
          foto_url: string | null
          post_original_id: string | null
          avaliacao_meta: unknown
          autor_id: string
          autor_tipo: string | null
          empresa_id: string | null
        }
      >,
      rows: unknown[]
    ) => {
      for (const raw of rows) {
        const p = raw as {
          id: string
          tipo: string | null
          texto: string | null
          conteudo_url: string | null
          foto_url: string | null
          post_original_id: string | null
          avaliacao_meta: unknown
          autor_id: string
          autor_tipo?: string | null
          empresa_id?: string | null
        }
        acc[String(p.id)] = {
          ...p,
          autor_tipo: p.autor_tipo != null ? String(p.autor_tipo) : null,
          empresa_id: p.empresa_id != null ? String(p.empresa_id) : null,
          conteudo_url: p.conteudo_url ? normalizarUrlFotoPost(String(p.conteudo_url)) : null,
          foto_url: p.foto_url ? normalizarUrlFotoPost(String(p.foto_url)) : null,
        }
      }
      return acc
    }

    const fetchPostsChunked = async (ids: string[]) => {
      const CHUNK = 80
      const rows: unknown[] = []
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK)
        const { data, error } = await supabase.from('posts').select(sel).in('id', chunk)
        if (error) return { error, rows: [] as unknown[] }
        if (data?.length) rows.push(...data)
      }
      return { error: null, rows }
    }

    const { error, rows } = await fetchPostsChunked(uniq)
    if (error) {
      if (!merge) setPostMetaMap({})
      return {} as Record<
        string,
        {
          id: string
          tipo: string | null
          texto: string | null
          conteudo_url: string | null
          foto_url: string | null
          post_original_id: string | null
          avaliacao_meta: unknown
          autor_id: string
          autor_tipo: string | null
          empresa_id: string | null
        }
      >
    }
    let m = mergeRows({}, rows)

    const originais = [...new Set(Object.values(m).map((p) => p.post_original_id).filter((x): x is string => Boolean(x)))].filter((id) => !m[id])

    if (originais.length > 0) {
      const { error: origErr, rows: origRows } = await fetchPostsChunked(originais)
      if (!origErr && origRows.length > 0) {
        m = mergeRows(m, origRows)
      }
    }

    const postsAvaliacao = Object.values(m).filter((p) => {
      const tipo = String(p.tipo ?? '').toLowerCase()
      return tipo === 'avaliacao' && p.avaliacao_meta && typeof p.avaliacao_meta === 'object' && !Array.isArray(p.avaliacao_meta)
    })

    if (postsAvaliacao.length > 0) {
      const empresaIds = new Set<string>()
      const profissionalIds = new Set<string>()

      for (const p of postsAvaliacao) {
        const meta = p.avaliacao_meta as Record<string, unknown>
        const alvoTipo = String(meta.alvo_tipo ?? '').toLowerCase()
        const empresaId = meta.empresa_id != null ? String(meta.empresa_id).trim() : ''
        const profissionalId =
          meta.profissional_id != null
            ? String(meta.profissional_id).trim()
            : alvoTipo === 'profissional' && meta.alvo_id != null
              ? String(meta.alvo_id).trim()
              : ''
        if (empresaId) empresaIds.add(empresaId)
        if (profissionalId) profissionalIds.add(profissionalId)
      }

      const empresaIdsArr = [...empresaIds]
      const profissionalIdsArr = [...profissionalIds]
      const [empRes, profIdRes, profUsuarioRes] = await Promise.all([
        empresaIdsArr.length > 0
          ? supabase.from('empresas').select('id, nome_fantasia, nome_usuario, foto_url').in('id', empresaIdsArr)
          : Promise.resolve({ data: [], error: null }),
        profissionalIdsArr.length > 0
          ? supabase
              .from('profissionais')
              .select('id, usuario_id, nome_completo, nome_usuario, foto_perfil_url, foto_url')
              .in('id', profissionalIdsArr)
          : Promise.resolve({ data: [], error: null }),
        profissionalIdsArr.length > 0
          ? supabase
              .from('profissionais')
              .select('id, usuario_id, nome_completo, nome_usuario, foto_perfil_url, foto_url')
              .in('usuario_id', profissionalIdsArr)
          : Promise.resolve({ data: [], error: null }),
      ])

      const empresasAtuais = new Map<string, { nome_fantasia?: string | null; nome_usuario?: string | null; foto_url?: string | null }>()
      if (!empRes.error) {
        for (const raw of empRes.data ?? []) {
          const e = raw as { id?: string | null; nome_fantasia?: string | null; nome_usuario?: string | null; foto_url?: string | null }
          const id = e.id != null ? String(e.id) : ''
          if (id) empresasAtuais.set(id, e)
        }
      }

      type ProfAtual = {
        id?: string | null
        usuario_id?: string | null
        nome_completo?: string | null
        nome_usuario?: string | null
        foto_perfil_url?: string | null
        foto_url?: string | null
      }
      const profissionaisAtuais = new Map<string, ProfAtual>()
      for (const res of [profIdRes, profUsuarioRes]) {
        if (res.error) continue
        for (const raw of res.data ?? []) {
          const p = raw as ProfAtual
          const id = p.id != null ? String(p.id) : ''
          const uid = p.usuario_id != null ? String(p.usuario_id) : ''
          if (id) profissionaisAtuais.set(id, p)
          if (uid) profissionaisAtuais.set(uid, p)
        }
      }

      for (const p of postsAvaliacao) {
        const meta = p.avaliacao_meta as Record<string, unknown>
        const alvoTipo = String(meta.alvo_tipo ?? '').toLowerCase()
        const empresaId = meta.empresa_id != null ? String(meta.empresa_id).trim() : ''
        const profissionalId =
          meta.profissional_id != null
            ? String(meta.profissional_id).trim()
            : alvoTipo === 'profissional' && meta.alvo_id != null
              ? String(meta.alvo_id).trim()
              : ''
        const emp = empresaId ? empresasAtuais.get(empresaId) : null
        if (emp) {
          p.avaliacao_meta = {
            ...meta,
            nome_fantasia: emp.nome_fantasia != null ? String(emp.nome_fantasia) : meta.nome_fantasia,
            nome_usuario: emp.nome_usuario != null ? String(emp.nome_usuario) : meta.nome_usuario,
            foto_url: emp.foto_url != null && String(emp.foto_url).trim() !== '' ? String(emp.foto_url) : null,
          }
          continue
        }
        const prof = profissionalId ? profissionaisAtuais.get(profissionalId) : null
        if (prof) {
          const fotoPerfil =
            prof.foto_perfil_url != null && String(prof.foto_perfil_url).trim() !== ''
              ? String(prof.foto_perfil_url)
              : prof.foto_url != null && String(prof.foto_url).trim() !== ''
                ? String(prof.foto_url)
                : null
          p.avaliacao_meta = {
            ...meta,
            alvo_tipo: 'profissional',
            nome_fantasia: prof.nome_completo != null ? String(prof.nome_completo) : meta.nome_fantasia,
            nome_usuario: prof.nome_usuario != null ? String(prof.nome_usuario) : meta.nome_usuario,
            foto_url: fotoPerfil,
          }
        }
      }
    }

    if (merge) {
      setPostMetaMap((prev) => ({ ...prev, ...m }))
    } else {
      setPostMetaMap(m)
    }

    const empresaIdsPost = [
      ...new Set(
        Object.values(m)
          .filter((p) => postMetaEhConteudoEmpresa(p) && p.empresa_id)
          .map((p) => String(p.empresa_id))
          .filter(Boolean)
      ),
    ]
    if (empresaIdsPost.length > 0) {
      const { data: empRows, error: empErr } = await supabase
        .from('empresas')
        .select('id, nome_fantasia, nome_usuario, foto_url, docs_verificado, status')
        .in('id', empresaIdsPost)
      if (!empErr && empRows) {
        const mapaEmp: EmpresaAvaliacaoMap = {}
        for (const raw of empRows) {
          const e = raw as {
            id: string
            nome_fantasia?: string | null
            nome_usuario?: string | null
            foto_url?: string | null
            docs_verificado?: boolean | null
            status?: string | null
          }
          const id = String(e.id ?? '')
          if (!id) continue
          mapaEmp[id] = {
            nome:
              e.nome_fantasia != null && String(e.nome_fantasia).trim() !== ''
                ? String(e.nome_fantasia).trim()
                : 'Empresa',
            username:
              e.nome_usuario != null && String(e.nome_usuario).trim() !== ''
                ? String(e.nome_usuario).trim()
                : '',
            foto_url: e.foto_url != null && String(e.foto_url).trim() !== '' ? String(e.foto_url) : null,
            verificado: contaVerificadaDocumentacao('empresa', e),
          }
        }
        if (Object.keys(mapaEmp).length > 0) {
          setEmpresaAvaliacaoMap((prev) => ({ ...prev, ...mapaEmp }))
        }
      }
    }
    return m
  }, [])

  const carregarEmpresasAvaliacoes = useCallback(async (rows: AtividadeRow[], opcoes?: { merge?: boolean }) => {
    const merge = Boolean(opcoes?.merge)
    const empresaIds = [
      ...new Set(
        rows.flatMap((r) => {
          const ids: string[] = []
          if (r.tipo === 'avaliou') {
            const ex = r.dados_extras ?? {}
            const aval = typeof ex.empresa_id === 'string' && ex.empresa_id.trim() !== '' ? ex.empresa_id.trim() : String(r.alvo_id ?? '').trim()
            if (aval) ids.push(aval)
          }
          const inter = empresaInteratorIdDeAtividade(r)
          if (inter) ids.push(inter)
          return ids
        })
      ),
    ]

    if (ehAnfitriao && empresaHospedagemId) {
      empresaIds.push(empresaHospedagemId)
    }
    if (ehGuia && empresaAgenciaId) {
      empresaIds.push(empresaAgenciaId)
    }
    if (ehVan && empresaAgenciaVanId) {
      empresaIds.push(empresaAgenciaVanId)
    }

    const uniqEmpresaIds = [...new Set(empresaIds.filter(Boolean))]

    if (uniqEmpresaIds.length === 0) {
      if (!merge) setEmpresaAvaliacaoMap({})
      return
    }

    const { data, error } = await supabase
      .from('empresas')
      .select('id, nome_fantasia, nome_usuario, foto_url, docs_verificado, status')
      .in('id', uniqEmpresaIds)

    if (error || !data) {
      if (!merge) setEmpresaAvaliacaoMap({})
      return
    }

    const mapa: EmpresaAvaliacaoMap = {}
    for (const raw of data) {
      const e = raw as {
        id: string
        nome_fantasia?: string | null
        nome_usuario?: string | null
        foto_url?: string | null
        docs_verificado?: boolean | null
        status?: string | null
      }
      const id = String(e.id ?? '')
      if (!id) continue
      mapa[id] = {
        nome:
          e.nome_fantasia != null && String(e.nome_fantasia).trim() !== ''
            ? String(e.nome_fantasia).trim()
            : 'Empresa',
        username:
          e.nome_usuario != null && String(e.nome_usuario).trim() !== '' ? String(e.nome_usuario).trim() : '',
        foto_url: e.foto_url != null && String(e.foto_url).trim() !== '' ? String(e.foto_url) : null,
        verificado: Boolean(e.docs_verificado) && String(e.status ?? '').toLowerCase() === 'aprovado',
      }
    }

    if (merge) {
      setEmpresaAvaliacaoMap((prev) => ({ ...prev, ...mapa }))
    } else {
      setEmpresaAvaliacaoMap(mapa)
    }
  }, [ehAnfitriao, empresaHospedagemId, ehGuia, empresaAgenciaId, ehVan, empresaAgenciaVanId])

  const aplicarRemocaoLocal = useCallback(
    (
      crit: {
        autorId?: string
        postId?: string
        comentarioId?: string
        curtidaId?: string
        atividadeId?: string
        seguidorId?: string
        seguidoId?: string
      } | null
    ) => {
      if (!crit) return
      setListaAmigos((prev) => filtrarAtividadesAposDescurtir(prev, crit))
      setListaMinha((prev) => filtrarAtividadesAposDescurtir(prev, crit))
    },
    []
  )

  const recarregar = useCallback(async () => {
    const seq = ++recarregarSeqRef.current
    const aindaValido = () => seq === recarregarSeqRef.current

    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!aindaValido()) return
    const uid = session?.user?.id ?? null
    setMeuId(uid)
    setMeuEmail(session?.user?.email ?? null)
    if (!uid) {
      setCarregando(false)
      setMinhaEmpresaAtividades(null)
      setListaAmigos([])
      setListaMinha([])
      setEmpresaAvaliacaoMap({})
      setQtdSeguindo(0)
      setQtdSeguindoRede(0)
      seguindoRef.current = []
      seguindoRedeRef.current = []
      gestoresAnfitriaoRef.current = new Set()
      setOffsetAmigos(0)
      setOffsetMinha(0)
      setTemMaisAmigos(false)
      setTemMaisMinha(false)
      setErroAmigos(null)
      setStoriesRepostAtivos(new Set())
      setStoriesRepostAtivosPronto(false)
      setStoryMetaMap({})
      return
    }

    setStoriesRepostAtivosPronto(false)

    const { data: urow } = await supabase.from('usuarios').select('role').eq('id', uid).maybeSingle()
    if (!aindaValido()) return
    const role = (urow as { role?: string } | null)?.role ?? null
    setMeuRole(role)

    const comoEmpresaDual =
      profissionalOperaComoEmpresaHospedagem(
        role,
        ehAnfitriao,
        modoEfetivo,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      ) ||
      profissionalOperaComoEmpresaAgencia(
        role,
        ehGuia,
        modoGuiaEfetivo,
        empresaAgenciaId,
        empresaAgenciaLiberada,
      ) ||
      profissionalOperaComoEmpresaAgenciaVan(
        role,
        ehVan,
        modoVanEfetivo,
        empresaAgenciaVanId,
        empresaAgenciaVanLiberada,
      )

    if (role === 'empresa') {
      setErroAmigos(null)
      setListaAmigos([])
      setEmpresaAvaliacaoMap({})
      setQtdSeguindo(0)
      setQtdSeguindoRede(0)
      seguindoRef.current = []
      seguindoRedeRef.current = []
      gestoresAnfitriaoRef.current = new Set()
      setOffsetAmigos(0)
      setTemMaisAmigos(false)
      setTemMaisMinha(false)

      const limEmp = ATIVIDADES_LIMITE_MINHA_CONTA
      const minhaEmpresaRes = await supabase
        .from('atividades')
        .select('*')
        .eq('usuario_id', uid)
        .order('created_at', { ascending: false })
        .range(0, limEmp - 1)

      if (minhaEmpresaRes.error && process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.error('[Atividades][empresa] erro ao carregar Minha conta:', minhaEmpresaRes.error)
      }

      const minhaEmpresaRaw = ((minhaEmpresaRes.data ?? []) as AtividadeRow[]).filter(
        atividadeVisivelNaMinhaContaEmpresa,
      )
      const minhaEmpresa = (await enriquecerAtividadesEmpresaInterator(
        supabase,
        minhaEmpresaRaw,
      )) as AtividadeRow[]
      setListaMinha(minhaEmpresa)
      setOffsetMinha(minhaEmpresa.length)

      await carregarPerfis(minhaEmpresa, { merge: false })
      await carregarEmpresasAvaliacoes(minhaEmpresa, { merge: false })

      const postIdsEmp: string[] = []
      for (const r of minhaEmpresa) {
        if (r.tipo === 'curtiu_post') postIdsEmp.push(r.alvo_id)
        const ex = r.dados_extras
        if (ex && typeof ex === 'object') {
          const pid = ex.post_id
          if (typeof pid === 'string') postIdsEmp.push(pid)
        }
      }
      await carregarPostsMeta(postIdsEmp, { merge: false })

      await carregarStoriesMeta(minhaEmpresa, { merge: false })
      await carregarStoriesRepostAtivos(minhaEmpresa)

      setCarregando(false)
      return
    }

    setMinhaEmpresaAtividades(null)

    if (comoEmpresaDual) {
      setErroAmigos(null)
      setListaAmigos([])
      setQtdSeguindo(0)
      setQtdSeguindoRede(0)
      seguindoRef.current = []
      seguindoRedeRef.current = []
      gestoresAnfitriaoRef.current = new Set()
      setOffsetAmigos(0)
      setTemMaisAmigos(false)

      const operaAgencia = profissionalOperaComoEmpresaAgencia(
        role,
        ehGuia,
        modoGuiaEfetivo,
        empresaAgenciaId,
        empresaAgenciaLiberada,
      )
      const operaAgenciaVan = profissionalOperaComoEmpresaAgenciaVan(
        role,
        ehVan,
        modoVanEfetivo,
        empresaAgenciaVanId,
        empresaAgenciaVanLiberada,
      )
      const operaHospedagem = profissionalOperaComoEmpresaHospedagem(
        role,
        ehAnfitriao,
        modoEfetivo,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      )
      const empresaIdsDual = [
        ...(operaAgencia && empresaAgenciaId ? [String(empresaAgenciaId).trim()] : []),
        ...(operaAgenciaVan && empresaAgenciaVanId ? [String(empresaAgenciaVanId).trim()] : []),
        ...(operaHospedagem && empresaHospedagemId ? [String(empresaHospedagemId).trim()] : []),
      ].filter(Boolean)

      const minhaHospRes = await supabase
        .from('atividades')
        .select('*')
        .eq('usuario_id', uid)
        .neq('autor_id', uid)
        .not('tipo', 'in', '(avaliou,seguiu_empresa)')
        .order('created_at', { ascending: false })
        .range(0, ATIVIDADES_LIMITE_MINHA_CONTA - 1)

      if (!aindaValido()) return

      if (minhaHospRes.error && process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.error('[Atividades][agencia/hospedagem] erro query Minha conta:', minhaHospRes.error)
      }

      const minhaHospRaw = ((minhaHospRes.data ?? []) as AtividadeRow[]).filter(
        atividadeVisivelNaMinhaContaEmpresa,
      )
      const minhaHospEnrich = (await enriquecerAtividadesEmpresaInterator(
        supabase,
        minhaHospRaw,
      )) as AtividadeRow[]
      if (!aindaValido()) return

      const postIdsHosp: string[] = []
      for (const r of minhaHospEnrich) {
        if (r.tipo === 'curtiu_post' || r.tipo === 'repostou_post') {
          if (r.alvo_id) postIdsHosp.push(String(r.alvo_id))
        }
        const ex = r.dados_extras
        if (ex && typeof ex === 'object') {
          const pid = typeof ex.post_id === 'string' ? ex.post_id : ''
          if (pid) postIdsHosp.push(pid)
          const orig = typeof ex.post_original_id === 'string' ? ex.post_original_id : ''
          if (orig) postIdsHosp.push(orig)
        }
      }

      const [postMetaLocal, storyMetaLocal] = await Promise.all([
        carregarPostsMeta(postIdsHosp, { merge: false }),
        carregarStoriesMeta(minhaHospEnrich, { merge: false }),
      ])
      await carregarStoriesRepostAtivos(minhaHospEnrich)
      if (!aindaValido()) return

      const ctxFiltro = {
        postMetaMap: postMetaLocal ?? {},
        storyMetaMap: storyMetaLocal ?? {},
      }
      const minhaHospFiltrada = minhaHospEnrich.filter((r) =>
        atividadeVisivelMinhaContaModoHospedagem(r, uid, ctxFiltro, {
          empresaIds: empresaIdsDual,
        }),
      )

      setListaMinha(minhaHospFiltrada)
      setOffsetMinha(minhaHospFiltrada.length)
      setTemMaisMinha(false)

      await carregarPerfis(minhaHospFiltrada, { merge: false })
      await carregarEmpresasAvaliacoes(minhaHospFiltrada, { merge: false })
      if (!aindaValido()) return

      setCarregando(false)
      return
    }

    const [{ rede: seguindoRede, empresas: seguindoEmpresas }, gestoresAnfitriao] = await Promise.all([
      fetchSeguidosRedeEEmpresasAtividades(supabase, uid, {
        incluirModoApresentacao: modoAtivo,
        ecossistemaId: ecoId,
      }),
      fetchUsuarioIdsGestoresAnfitriaoGuia(supabase, {
        incluirModoApresentacao: modoAtivo,
        ecossistemaId: ecoId,
      }),
    ])
    if (!aindaValido()) return
    const seguindo = [...new Set([...seguindoRede, ...seguindoEmpresas])].filter(
      (id) => Boolean(id) && id !== uid,
    )
    seguindoRef.current = seguindo
    seguindoRedeRef.current = seguindoRede
    gestoresAnfitriaoRef.current = new Set(gestoresAnfitriao)
    setQtdSeguindoRede(seguindoRede.length)
    setQtdSeguindo(seguindo.length)

    const lim = ATIVIDADES_LIMITE_PAGINA
    setErroAmigos(null)

    const [amigosRes, minhaRes, outboundRes] = await Promise.all([
      seguindo.length
        ? supabase
            .from('atividades')
            .select('*')
            .in('autor_id', seguindo)
            /* Destinatário = eu → fica só na aba "Minha conta"; aqui só o que seguidos fazem no conteúdo de terceiros. */
            .neq('usuario_id', uid)
            .not('tipo', 'in', '(avaliou,marcou_em_story,marcou_empresa_foto,repostou_post)')
            .order('created_at', { ascending: false })
            .range(0, lim - 1)
        : Promise.resolve({ data: [] as AtividadeRow[], error: null }),
      supabase
        .from('atividades')
        .select('*')
        .eq('usuario_id', uid)
        .neq('autor_id', uid)
        /* Um único `not…in`: dois `.neq('tipo', …)` no mesmo campo podem colidir no PostgREST. */
        .not('tipo', 'in', '(avaliou,seguiu_empresa)')
        .order('created_at', { ascending: false })
        .range(0, ATIVIDADES_LIMITE_MINHA_CONTA - 1),
      supabase
        .from('atividades')
        .select('*')
        .eq('autor_id', uid)
        .neq('usuario_id', uid)
        .not('tipo', 'in', '(avaliou,seguiu_empresa,marcou_em_story,marcou_empresa_foto,repostou_post)')
        .order('created_at', { ascending: false })
        .range(0, lim - 1),
    ])

    logDiagAmigos('resposta atividades (amigos)', { uid, seguindo, res: amigosRes })
    if (minhaRes.error && process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.error('[Atividades][diag] erro query Minha conta:', minhaRes.error)
    }

    if (outboundRes.error && process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.error('[Atividades][diag] erro query outbound (Seguindo):', outboundRes.error)
    }

    if (amigosRes.error) {
      const msg = amigosRes.error.message ?? String(amigosRes.error)
      setErroAmigos(msg)
      // eslint-disable-next-line no-console
      console.error('[Atividades][Amigos] erro ao carregar atividades de amigos:', amigosRes.error)
    }

    const amigosPaginaRaw = (amigosRes.data ?? []) as AtividadeRow[]
    const amigosPaginaLen = amigosPaginaRaw.length
    const amigosRaw = mergeAtividadesPorId(
      amigosPaginaRaw,
      (outboundRes.data ?? []) as AtividadeRow[],
    )
    const minhaRaw = ((minhaRes.data ?? []) as AtividadeRow[]).filter((row) =>
      atividadeVisivelNaMinhaContaPessoal(row, uid),
    )
    const [amigos, minha] = (await Promise.all([
      enriquecerAtividadesEmpresaInterator(supabase, amigosRaw),
      enriquecerAtividadesEmpresaInterator(supabase, minhaRaw),
    ])) as [AtividadeRow[], AtividadeRow[]]

    logDiagAmigos('após parse', { uid, seguindo, amigosLen: amigos.length, res: amigosRes })

    setListaAmigos(amigos)
    setListaMinha(minha)
    /* Offset / temMais só da query paginada de amigos (não do merge com outbound). */
    offsetAmigosRef.current = amigosPaginaLen
    setOffsetAmigos(amigosPaginaLen)
    setOffsetMinha(minha.length)
    temMaisAmigosRef.current = amigosPaginaLen === lim
    setTemMaisAmigos(amigosPaginaLen === lim)
    setTemMaisMinha(false)

    const todos = [...amigos, ...minha]
    await Promise.all([
      carregarPerfis(todos, { merge: false }),
      carregarEmpresasAvaliacoes(todos, { merge: false }),
      (async () => {
        const postIds: string[] = []
        for (const r of todos) {
          if (r.tipo === 'curtiu_post' || r.tipo === 'repostou_post') postIds.push(r.alvo_id)
          const ex = r.dados_extras
          if (ex && typeof ex === 'object') {
            const pid = ex.post_id
            if (typeof pid === 'string') postIds.push(pid)
            const orig = ex.post_original_id
            if (typeof orig === 'string') postIds.push(orig)
          }
        }
        await carregarPostsMeta(postIds, { merge: false })
      })(),
      carregarStoriesMeta(todos, { merge: false }),
    ])
    await carregarStoriesRepostAtivos(todos)
    if (!aindaValido()) return

    setCarregando(false)
  }, [
    carregarEmpresasAvaliacoes,
    carregarPerfis,
    carregarPostsMeta,
    carregarStoriesMeta,
    carregarStoriesRepostAtivos,
    modoAtivo,
    ehAnfitriao,
    modoEfetivo,
    empresaHospedagemId,
    empresaHospedagemLiberada,
    ehGuia,
    modoGuiaEfetivo,
    empresaAgenciaId,
    empresaAgenciaLiberada,
    ehVan,
    modoVanEfetivo,
    empresaAgenciaVanId,
    empresaAgenciaVanLiberada,
    ecoId,
  ])

  const carregarMaisAtividades = useCallback(async () => {
    if (carregandoMaisRef.current) return
    if (somenteMinhaContaEmpresa) return
    const uid = meuId
    if (!uid) return
    /* Scroll infinito só na aba Seguindo (amigos). */
    if (abaRef.current !== 'amigos') return
    const seg = seguindoRef.current
    if (seg.length === 0 || !temMaisAmigosRef.current) return

    carregandoMaisRef.current = true
    setCarregandoMais(true)
    const lim = ATIVIDADES_LIMITE_PAGINA
    let agendarRefill = false
    try {
      const start = offsetAmigosRef.current
      const { data, error } = await supabase
        .from('atividades')
        .select('*')
        .in('autor_id', seg)
        .neq('usuario_id', uid)
        .not('tipo', 'in', '(avaliou,marcou_em_story,marcou_empresa_foto,repostou_post)')
        .order('created_at', { ascending: false })
        .range(start, start + lim - 1)
      if (error) {
        // eslint-disable-next-line no-console
        console.error('[Atividades][Amigos] carregarMaisAtividades:', error)
        setErroAmigos(error.message ?? String(error))
        return
      }
      setErroAmigos(null)
      const novasRaw = (data ?? []) as AtividadeRow[]
      const fetchLen = novasRaw.length
      if (fetchLen === 0) {
        temMaisAmigosRef.current = false
        setTemMaisAmigos(false)
        return
      }
      const novas = (await enriquecerAtividadesEmpresaInterator(supabase, novasRaw)) as AtividadeRow[]
      setListaAmigos((prev) => mergeAtividadesPorId(prev, novas))
      /* Offset avança pelo tamanho do fetch bruto (não pelo que passou nos filtros de UI). */
      const nextOffset = start + fetchLen
      offsetAmigosRef.current = nextOffset
      setOffsetAmigos(nextOffset)
      const aindaTem = fetchLen === lim
      temMaisAmigosRef.current = aindaTem
      setTemMaisAmigos(aindaTem)
      /* Continua se ainda há páginas e o sentinela segue na tela (lista filtrada curta). */
      agendarRefill = aindaTem

      const postIds: string[] = []
      for (const r of novas) {
        if (r.tipo === 'curtiu_post') postIds.push(r.alvo_id)
        const ex = r.dados_extras
        if (ex && typeof ex === 'object') {
          const pid = ex.post_id
          if (typeof pid === 'string') postIds.push(pid)
        }
      }

      void Promise.all([
        carregarPerfis(novas, { merge: true }),
        carregarEmpresasAvaliacoes(novas, { merge: true }),
        carregarPostsMeta(postIds, { merge: true }),
        carregarStoriesMeta(novas, { merge: true }),
      ]).then(() => carregarStoriesRepostAtivos(novas, { merge: true }))

      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.log('[Atividades][Amigos] carregarMais', {
          start,
          fetchLen,
          nextOffset,
          aindaTem,
        })
      }
    } finally {
      carregandoMaisRef.current = false
      setCarregandoMais(false)
      // Se o sentinela ainda está na viewport (lista curta / filtros), pede a próxima página.
      if (agendarRefill) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (abaRef.current !== 'amigos' || !temMaisAmigosRef.current || carregandoMaisRef.current) {
              return
            }
            const el = sentinelRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            const margem = 280
            if (rect.top < (typeof window !== 'undefined' ? window.innerHeight : 0) + margem) {
              void carregarMaisAtividades()
            }
          })
        })
      }
    }
  }, [meuId, somenteMinhaContaEmpresa, carregarEmpresasAvaliacoes, carregarPerfis, carregarPostsMeta, carregarStoriesMeta, carregarStoriesRepostAtivos])

  /** Dispara load more quando o sentinela entra na área visível (IO + scroll, pois IO sozinho falha em alguns casos). */
  const tentarCarregarMaisSeSentinelaVisivel = useCallback(() => {
    if (abaRef.current !== 'amigos') return
    if (!temMaisAmigosRef.current || carregandoMaisRef.current) return
    const el = sentinelRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const margem = 280
    if (rect.top < window.innerHeight + margem && rect.bottom > -margem) {
      void carregarMaisAtividades()
    }
  }, [carregarMaisAtividades])

  useEffect(() => {
    if (!dualModoPronto || !ecoCarregou) return
    void recarregar()
  }, [recarregar, dualModoPronto, ecoCarregou])

  useEffect(() => {
    const onModoDual = () => {
      void recarregar()
    }
    window.addEventListener('anfitriao-modo-change', onModoDual)
    window.addEventListener('guia-modo-change', onModoDual)
    window.addEventListener('van-modo-change', onModoDual)
    return () => {
      window.removeEventListener('anfitriao-modo-change', onModoDual)
      window.removeEventListener('guia-modo-change', onModoDual)
      window.removeEventListener('van-modo-change', onModoDual)
    }
  }, [recarregar])

  useEffect(() => {
    const onRedeReload = () => {
      void recarregar()
    }
    window.addEventListener('guia-feed-rede-reload', onRedeReload)
    return () => window.removeEventListener('guia-feed-rede-reload', onRedeReload)
  }, [recarregar])

  useEffect(() => {
    const onReload = (e: Event) => {
      const detail =
        e instanceof CustomEvent
          ? (e.detail as {
              autorId?: string
              postId?: string
              comentarioId?: string
              curtidaId?: string
              atividadeId?: string
              seguidorId?: string
              seguidoId?: string
            } | null)
          : null
      aplicarRemocaoLocal(detail)
      void recarregar()
    }
    window.addEventListener(GUIA_ATIVIDADES_RELOAD_EVENT, onReload as EventListener)
    return () => window.removeEventListener(GUIA_ATIVIDADES_RELOAD_EVENT, onReload as EventListener)
  }, [recarregar, aplicarRemocaoLocal])

  /** Seguidores com a aba aberta: reflete DELETE em `atividades` após descurtir (trigger no banco). */
  useEffect(() => {
    if (!meuId) return
    let debounceTimer: ReturnType<typeof setTimeout> | undefined
    const agendarRecarga = () => {
      if (debounceTimer !== undefined) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined
        void recarregar()
      }, 400)
    }
    const soltarRt = ativarRealtime()
    const channel = supabase
      .channel(`atividades-sync-${meuId}`)
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'atividades', filter: `usuario_id=eq.${meuId}` },
        (payload) => {
          if (process.env.NODE_ENV === 'development') {
            // eslint-disable-next-line no-console
            console.log('[Atividades][Realtime] DELETE atividade', payload)
          }
          const old = payload.old as { id?: string } | undefined
          if (old?.id) {
            aplicarRemocaoLocal({ atividadeId: String(old.id) })
          }
          agendarRecarga()
        }
      )
      .subscribe((status) => {
        if (process.env.NODE_ENV === 'development') {
          // eslint-disable-next-line no-console
          console.log('[Atividades][Realtime] subscription status:', status)
        }
      })
    return () => {
      if (debounceTimer !== undefined) clearTimeout(debounceTimer)
      soltarRt()
      void supabase.removeChannel(channel)
    }
  }, [meuId, recarregar, aplicarRemocaoLocal])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void recarregar()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [recarregar])

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    // eslint-disable-next-line no-console
    console.log('[Atividades][diag] listaAmigos atualizada, length:', listaAmigos.length)
  }, [listaAmigos])

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    // eslint-disable-next-line no-console
    console.log('[Atividades][diag] meuRole / meuId:', {
      meuRole,
      meuId: meuId ? `${meuId.slice(0, 8)}…` : null,
    })
  }, [meuRole, meuId])

  const marcarMinhaLidas = useCallback(async () => {
    if (!meuId) return
    zerarBadgeAtividadesMinhaConta()
    setListaMinha((prev) => prev.map((r) => ({ ...r, lida: true })))
    const { error } = await supabase
      .from('atividades')
      .update({ lida: true })
      .eq('usuario_id', meuId)
      .eq('lida', false)
    if (error) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(GUIA_ATIVIDADES_BADGE_EVENT))
      }
      return
    }
  }, [meuId])

  const onAba = useCallback(
    (a: 'amigos' | 'minha') => {
      setAba(a)
      if (a === 'minha') void marcarMinhaLidas()
      if (a === 'amigos' && typeof window !== 'undefined') {
        window.localStorage.setItem(LS_AMIGOS_VISTO, new Date().toISOString())
      }
      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0)
      }
    },
    [marcarMinhaLidas]
  )

  /** Conta empresa / agência / hospedagem: só aba “Minha conta”. */
  useEffect(() => {
    if (somenteMinhaContaEmpresa && meuId) {
      onAba('minha')
    }
  }, [meuId, onAba, somenteMinhaContaEmpresa])

  const SWIPE_MIN_PX = 60
  const SWIPE_DOMINANCIA = 1.5

  const gestoComecouDentroDeModal = useCallback((target: EventTarget | null) => {
    if (!target) return false
    const el = target as Element
    if (!el || typeof (el as Element).closest !== 'function') return false
    /** Qualquer modal (incl. ModalVisualizacao) deve capturar swipe localmente. */
    return Boolean(el.closest('[role="dialog"]'))
  }, [])

  const tentarTrocarAbaPorSwipe = useCallback(
    (dx: number, dy: number) => {
      if (somenteMinhaContaEmpresa) return
      if (Math.abs(dx) < SWIPE_MIN_PX) return
      if (Math.abs(dx) <= Math.abs(dy) * SWIPE_DOMINANCIA) return
      if (dx < 0) {
        // esquerda → Minha conta
        if (aba !== 'minha') onAba('minha')
      } else {
        // direita → Amigos
        if (aba !== 'amigos') onAba('amigos')
      }
    },
    [aba, onAba, somenteMinhaContaEmpresa]
  )

  const onTouchStartAtividades = useCallback((e: React.TouchEvent) => {
    if (gestoComecouDentroDeModal(e.target)) return
    const t = e.touches[0]
    if (!t) return
    swipeRef.current.pointerDown = true
    swipeRef.current.startX = t.clientX
    swipeRef.current.startY = t.clientY
    swipeRef.current.lastX = t.clientX
    swipeRef.current.lastY = t.clientY
  }, [gestoComecouDentroDeModal])

  const onTouchMoveAtividades = useCallback((e: React.TouchEvent) => {
    if (gestoComecouDentroDeModal(e.target)) return
    if (!swipeRef.current.pointerDown) return
    const t = e.touches[0]
    if (!t) return
    swipeRef.current.lastX = t.clientX
    swipeRef.current.lastY = t.clientY
  }, [gestoComecouDentroDeModal])

  const onTouchEndAtividades = useCallback(
    (e: React.TouchEvent) => {
      if (gestoComecouDentroDeModal(e.target)) return
      if (!swipeRef.current.pointerDown) return
      swipeRef.current.pointerDown = false
      const t = e.changedTouches[0]
      const endX = t?.clientX ?? swipeRef.current.lastX
      const endY = t?.clientY ?? swipeRef.current.lastY
      const dx = endX - swipeRef.current.startX
      const dy = endY - swipeRef.current.startY
      tentarTrocarAbaPorSwipe(dx, dy)
    },
    [tentarTrocarAbaPorSwipe, gestoComecouDentroDeModal]
  )

  const onPointerDownAtividades = useCallback((e: React.PointerEvent) => {
    // Desktop (mouse) para testes; touch usa onTouch* (evita duplicar).
    if (gestoComecouDentroDeModal(e.target)) return
    if (e.pointerType !== 'mouse') return
    swipeRef.current.pointerDown = true
    swipeRef.current.startX = e.clientX
    swipeRef.current.startY = e.clientY
    swipeRef.current.lastX = e.clientX
    swipeRef.current.lastY = e.clientY
  }, [gestoComecouDentroDeModal])

  const onPointerMoveAtividades = useCallback((e: React.PointerEvent) => {
    if (gestoComecouDentroDeModal(e.target)) return
    if (e.pointerType !== 'mouse') return
    if (!swipeRef.current.pointerDown) return
    swipeRef.current.lastX = e.clientX
    swipeRef.current.lastY = e.clientY
  }, [gestoComecouDentroDeModal])

  const onPointerUpAtividades = useCallback(
    (e: React.PointerEvent) => {
      if (gestoComecouDentroDeModal(e.target)) return
      if (e.pointerType !== 'mouse') return
      if (!swipeRef.current.pointerDown) return
      swipeRef.current.pointerDown = false
      const dx = e.clientX - swipeRef.current.startX
      const dy = e.clientY - swipeRef.current.startY
      tentarTrocarAbaPorSwipe(dx, dy)
    },
    [tentarTrocarAbaPorSwipe, gestoComecouDentroDeModal]
  )

  const listaAtividadesFiltrada = useMemo(() => {
    /* Minha Conta: inclui inbound direto + interações no meu conteúdo vindas da lista Seguindo (ex.: repost).
       Modo agência/hospedagem/empresa: NÃO mistura listaAmigos (conteúdo pessoal do profissional). */
    const raw =
      aba === 'minha'
        ? somenteMinhaContaEmpresa
          ? listaMinha
          : mergeAtividadesPorId(listaMinha, listaAmigos)
        : listaAmigos
    const ctxModo = {
      postMetaMap,
      storyMetaMap,
      seguidosRede: seguindoRedeRef.current,
      gestoresAnfitriao: gestoresAnfitriaoRef.current,
    }
    const comentariosVistos = new Set<string>()
    const seguidoresVistos = new Set<string>()
    const curtidasPostVistas = new Set<string>()
    return raw.filter((r) => {
      if (aba === 'minha' && meuId) {
        let okMinha = false
        if (somenteMinhaContaEmpresa) {
          okMinha = atividadeVisivelMinhaContaModoHospedagem(r, meuId, ctxModo, {
            empresaIds: empresaIdsMinhaContaModo,
          })
        } else if (ehAnfitriao && meuRole === 'profissional') {
          okMinha = atividadeVisivelMinhaContaModoAnfitriao(r, meuId, ctxModo)
        } else if (meuRole === 'empresa') {
          okMinha = atividadeInboundMinhaContaEhDoUsuario(r, meuId, ctxModo, { modoHospedagem: true }) === true
        } else {
          okMinha = atividadeInboundMinhaContaEhDoUsuario(r, meuId, ctxModo) === true
        }
        if (!okMinha) return false
      }
      if (aba === 'amigos' && meuId) {
        if (
          !atividadeVisivelNaAbaSeguindo(r, meuId, ctxModo, {
            operaComoEmpresaHospedagem,
            ehAnfitriao,
            role: meuRole,
          })
        ) {
          return false
        }
      }
      if (aba === 'amigos' && r.tipo === 'avaliou') return false
      if (r.tipo === 'repostou_post' && aba !== 'minha') return false
      if (r.tipo === 'seguiu_empresa') return false
      if (r.tipo === 'seguiu') {
        const ex = r.dados_extras ?? {}
        const seguidoTipo =
          typeof ex.seguido_tipo === 'string' ? ex.seguido_tipo.trim().toLowerCase() : ''
        if (seguidoTipo === 'empresa') return false
        const chave = chaveAtividadeSeguidor(r)
        if (chave) {
          if (seguidoresVistos.has(chave)) return false
          seguidoresVistos.add(chave)
        }
      }
      if (r.tipo === 'repostou_story') {
        if (!atividadeRepostStoryVisivel(r)) return false
        const storyId = storyIdDeAtividadeRepost(r)
        if (!storyId) return false
        if (storiesRepostAtivosPronto && !storiesRepostAtivos.has(storyId)) return false
      }
      if (r.tipo === 'curtiu_story') {
        if (
          !atividadeCurtiuStoryVisivel(r, storiesRepostAtivos, {
            abaMinhaConta: aba === 'minha',
            pronto: storiesRepostAtivosPronto,
          })
        ) {
          return false
        }
      }
      if (r.tipo === 'comentou' || r.tipo === 'curtiu_comentario') {
        const ex = r.dados_extras ?? {}
        const texto = typeof ex.texto === 'string' ? ex.texto.trim() : ''
        if (!texto) return false
        const comentarioId =
          typeof ex.comentario_id === 'string' && ex.comentario_id.trim() !== ''
            ? ex.comentario_id.trim()
            : r.tipo === 'curtiu_comentario'
              ? String(r.alvo_id ?? '').trim()
              : ''
        if (comentarioId) {
          const key = `${r.tipo}:${comentarioId}`
          if (comentariosVistos.has(key)) return false
          comentariosVistos.add(key)
        }
      }
      if (r.tipo === 'curtiu_post') {
        const chaveCurtida = chaveAtividadeCurtiuPost(r, postMetaMap)
        if (chaveCurtida) {
          if (curtidasPostVistas.has(chaveCurtida)) return false
          curtidasPostVistas.add(chaveCurtida)
        }
      }
      return true
    })
  }, [
    aba,
    listaAmigos,
    listaMinha,
    storiesRepostAtivos,
    storiesRepostAtivosPronto,
    postMetaMap,
    storyMetaMap,
    meuId,
    somenteMinhaContaEmpresa,
    empresaIdsMinhaContaModo,
    operaComoEmpresaHospedagem,
    ehAnfitriao,
    meuRole,
  ])

  /** Busca meta de posts curtidos que ainda não estão no mapa (ex.: bloco paginado). */
  useEffect(() => {
    const faltando: string[] = []
    const vistos = new Set<string>()
    for (const r of listaAtividadesFiltrada) {
      if (r.tipo !== 'curtiu_post' && r.tipo !== 'repostou_post' && r.tipo !== 'marcou_empresa_foto') continue
      const id = String(r.alvo_id ?? '').trim()
      if (!id || vistos.has(id) || postMetaMap[id]) continue
      vistos.add(id)
      faltando.push(id)
      const ex = r.dados_extras
      if (ex && typeof ex === 'object') {
        const orig = typeof ex.post_original_id === 'string' ? ex.post_original_id.trim() : ''
        if (orig && !vistos.has(orig) && !postMetaMap[orig]) {
          vistos.add(orig)
          faltando.push(orig)
        }
      }
    }
    if (faltando.length > 0) {
      void carregarPostsMeta(faltando, { merge: true })
    }
  }, [listaAtividadesFiltrada, postMetaMap, carregarPostsMeta])

  const itensAgrupados = useMemo((): ReturnType<typeof agruparAtividadesCurtidasPost> => {
    const ord = [...listaAtividadesFiltrada].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    const out = agruparAtividadesCurtidasPost(ord, postMetaMap).filter(atividadeAgrupadaTemUi)
    if (process.env.NODE_ENV === 'development' && aba === 'amigos') {
      // eslint-disable-next-line no-console
      console.log('[Atividades][Amigos][diag] itensAgrupados', {
        len: out.length,
        listaFiltradaLen: listaAtividadesFiltrada.length,
        primeiro: out[0] ?? null,
      })
    }
    return out
  }, [listaAtividadesFiltrada, postMetaMap, aba])

  useEffect(() => {
    if (aba !== 'amigos' || !temMaisAmigos) return

    const onIntersect: IntersectionObserverCallback = (entries) => {
      if (!entries[0]?.isIntersecting) return
      void carregarMaisAtividades()
    }

    const obs = new IntersectionObserver(onIntersect, {
      root: null,
      rootMargin: '280px',
      threshold: 0,
    })

    const el = sentinelRef.current
    if (el) obs.observe(el)

    const onScrollOrResize = () => {
      tentarCarregarMaisSeSentinelaVisivel()
    }
    window.addEventListener('scroll', onScrollOrResize, { passive: true })
    window.addEventListener('resize', onScrollOrResize)
    // Dispara já na montagem se o sentinela já está visível (lista curta).
    tentarCarregarMaisSeSentinelaVisivel()

    return () => {
      obs.disconnect()
      window.removeEventListener('scroll', onScrollOrResize)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [
    aba,
    temMaisAmigos,
    itensAgrupados.length,
    offsetAmigos,
    carregarMaisAtividades,
    tentarCarregarMaisSeSentinelaVisivel,
  ])

  const renderItem = (item: (typeof itensAgrupados)[number], idx: number) => {
    const modoMinhaConta = aba === 'minha'

    if (item.kind === 'curtiu_post_fotos') {
      const rowRef = item.rows[0]
      const inter = resolverPerfilInteractor(rowRef)
      const donorExibir = propsDonorDeCurtida({
        usuario_dono_id: item.usuario_dono_id,
        empresa_dono_id: item.empresa_dono_id,
        donor_tipo: item.donor_tipo,
      })
      /** Uma URL por linha (alinhada a `postIds`); placeholder se a meta ainda não tiver foto. */
      const urlsGrid = item.rows.map((r: AtividadeRow) => {
        const canonId = postCanonicoId(postMetaMap, r.alvo_id)
        const u = urlFotoPost(postMetaMap[canonId] ?? postMetaMap[r.alvo_id])
        return u && String(u).trim() !== '' ? String(u) : ''
      })
      return (
        <AtividadeCurtidas
          key={`cf-${item.persona_key}-${item.autor_id}-${item.empresa_dono_id ?? item.usuario_dono_id}-${item.donor_tipo}-${item.rows.map((r: AtividadeRow) => r.alvo_id).join('-')}`}
          interactorUsername={inter?.username ?? 'usuario'}
          interactorFoto={inter?.foto_perfil_url ?? null}
          donorUsername={donorExibir.donorUsername}
          hrefInteractor={hrefPerfilInteractor(rowRef)}
          hrefDonor={donorExibir.hrefDonor}
          urls={urlsGrid}
          postIds={item.rows.map((r: AtividadeRow) => postCanonicoId(postMetaMap, r.alvo_id) || String(r.alvo_id))}
          totalCurtidas={item.rows.length}
          tempoInteracao={formatarDataAtividades(item.created_at)}
          modoMinhaConta={modoMinhaConta}
          donorVerificado={donorExibir.donorVerificado}
          donorVerificadoTipo={donorExibir.donorVerificadoTipo}
          {...propsInteractor(inter)}
        />
      )
    }

    if (item.kind === 'curtiu_post_fotos_multi') {
      const rowRef = item.rows[0]
      const inter = resolverPerfilInteractor(rowRef)
      /** Uma URL por linha (alinhada a `postIds`); placeholder se a meta ainda não tiver foto. */
      const urlsGrid = item.rows.map((r: AtividadeRow) => {
        const canonId = postCanonicoId(postMetaMap, r.alvo_id)
        const u = urlFotoPost(postMetaMap[canonId] ?? postMetaMap[r.alvo_id])
        return u && String(u).trim() !== '' ? String(u) : ''
      })
      return (
        <AtividadeCurtidas
          key={`cfm-${item.persona_key}-${item.autor_id}-${item.rows.map((r: AtividadeRow) => r.alvo_id).join('-')}`}
          interactorUsername={inter?.username ?? 'usuario'}
          interactorFoto={inter?.foto_perfil_url ?? null}
          hrefInteractor={hrefPerfilInteractor(rowRef)}
          urls={urlsGrid}
          postIds={item.rows.map((r: AtividadeRow) => postCanonicoId(postMetaMap, r.alvo_id) || String(r.alvo_id))}
          totalCurtidas={item.rows.length}
          tempoInteracao={formatarDataAtividades(item.created_at)}
          modoMinhaConta={modoMinhaConta}
          modoColetivo
          {...propsInteractor(inter)}
        />
      )
    }

    if (item.kind === 'curtiu_post_solo') {
      const r = item.row
      const inter = resolverPerfilInteractor(r)
      const canonPost = postMetaCanonico(postMetaMap, r.alvo_id)
      const canonId = postCanonicoId(postMetaMap, r.alvo_id)
      const post = postMetaMap[r.alvo_id]
      const donoPost = resolverDonoPostAtividade(canonPost, r.usuario_id)
      const donorExibir = propsDonorDeCurtida({
        usuario_dono_id: donoPost.usuario_id,
        empresa_dono_id: donoPost.empresa_id,
        donor_tipo: donoPost.donor_tipo,
      })
      const textoPost =
        canonPost?.texto != null
          ? String(canonPost.texto)
          : post?.texto != null
            ? String(post.texto)
            : ''
      const hrefI = hrefPerfilInteractor(r)
      const hrefD = donorExibir.hrefDonor
      const postIdExibir = canonId || r.alvo_id
      const donorProps = {
        donorUsername: donorExibir.donorUsername,
        donorVerificado: donorExibir.donorVerificado,
        donorVerificadoTipo: donorExibir.donorVerificadoTipo,
      }

      if (item.categoria === 'verificacao_profissional') {
        const rawMeta = post?.avaliacao_meta
        const meta =
          rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
            ? { ...(rawMeta as Record<string, unknown>) }
            : {}
        const cat = typeof meta.categoria_rotulo === 'string' ? meta.categoria_rotulo : '—'
        return (
          <AtividadeCurtiuVerificacaoProfissional
            key={r.id}
            interactorUsername={inter?.username ?? 'usuario'}
            interactorFoto={inter?.foto_perfil_url ?? null}
            donorUsername={donorProps.donorUsername}
            hrefInteractor={hrefI}
            hrefDonor={hrefD}
            texto={textoPost}
            postId={postIdExibir}
            categoriaRotulo={cat}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            {...propsInteractor(inter)}
            donorVerificado={donorProps.donorVerificado}
            donorVerificadoTipo={donorProps.donorVerificadoTipo}
          />
        )
      }

      if (
        item.categoria === 'catalogo_produtos' ||
        item.categoria === 'catalogo_cardapio' ||
        item.categoria === 'catalogo_servicos' ||
        item.categoria === 'catalogo_atrativos' ||
        item.categoria === 'catalogo_acomodacoes'
      ) {
        const catPost = canonPost ?? post
        const produtos = produtosSnapCatalogoPost(catPost)
        const empId = empresaIdCatalogoPost(catPost)
        const kindCat =
          item.categoria === 'catalogo_acomodacoes'
            ? 'acomodacoes'
            : item.categoria === 'catalogo_atrativos'
              ? 'atrativos'
              : item.categoria === 'catalogo_servicos'
                ? 'servicos'
                : item.categoria === 'catalogo_cardapio'
                  ? 'cardapio'
                  : 'produtos'
        return (
          <AtividadeCatalogo
            key={r.id}
            variante="curtiu"
            kind={kindCat}
            interactorUsername={inter?.username ?? 'usuario'}
            interactorFoto={inter?.foto_perfil_url ?? null}
            donorUsername={donorProps.donorUsername}
            hrefInteractor={hrefI}
            hrefDonor={hrefD}
            postId={postIdExibir}
            produtos={produtos}
            empresaId={empId}
            empresaNome={donorProps.donorUsername}
            empresaFotoUrl={null}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            mostrarBotaoCatalogo={false}
            {...propsInteractor(inter)}
            donorVerificado={donorProps.donorVerificado}
            donorVerificadoTipo={donorProps.donorVerificadoTipo}
          />
        )
      }

      if (item.categoria === 'avaliacao') {
        const rawMeta = post?.avaliacao_meta
        const meta =
          rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
            ? { ...(rawMeta as Record<string, unknown>) }
            : null
        if (meta && typeof meta.comentario === 'string' && meta.feedback == null) meta.feedback = meta.comentario
        const empresaIdAvaliacao =
          meta?.empresa_id != null && String(meta.empresa_id).trim() !== ''
            ? String(meta.empresa_id).trim()
            : ''
        const empresaAvaliacaoCurtiu = empresaIdAvaliacao ? empresaAvaliacaoMap[empresaIdAvaliacao] : undefined
        return (
          <AtividadeCurtiuAvaliacao
            key={r.id}
            interactorUsername={inter?.username ?? 'usuario'}
            interactorFoto={inter?.foto_perfil_url ?? null}
            donorUsername={donorProps.donorUsername}
            hrefInteractor={hrefI}
            hrefDonor={hrefD}
            postId={postIdExibir}
            meta={meta}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            {...propsInteractor(inter)}
            donorVerificado={donorProps.donorVerificado}
            donorVerificadoTipo={donorProps.donorVerificadoTipo}
            empresaUsername={empresaAvaliacaoCurtiu?.username ?? ''}
            hrefEmpresa={empresaIdAvaliacao ? `/empresa/${encodeURIComponent(empresaIdAvaliacao)}` : ''}
            empresaVerificada={Boolean(empresaAvaliacaoCurtiu?.verificado)}
            empresaFoto={empresaAvaliacaoCurtiu?.foto_url ?? null}
          />
        )
      }

      if (item.categoria === 'repost') {
        const origId =
          canonPost?.post_original_id != null
            ? String(canonPost.post_original_id)
            : post?.post_original_id != null
              ? String(post.post_original_id)
              : canonId || null
        const orig = origId ? postMetaMap[String(origId)] : null
        if (
          postEhCatalogoProdutos(orig) ||
          postEhCatalogoProdutos(canonPost) ||
          postEhCatalogoCardapio(orig) ||
          postEhCatalogoCardapio(canonPost) ||
          postEhCatalogoServicos(orig) ||
          postEhCatalogoServicos(canonPost) ||
          postEhCatalogoAtrativos(orig) ||
          postEhCatalogoAtrativos(canonPost) ||
          postEhCatalogoAcomodacoes(orig) ||
          postEhCatalogoAcomodacoes(canonPost)
        ) {
          const catPost =
            postEhCatalogoProdutos(orig) ||
            postEhCatalogoCardapio(orig) ||
            postEhCatalogoServicos(orig) ||
            postEhCatalogoAtrativos(orig) ||
            postEhCatalogoAcomodacoes(orig)
              ? orig
              : canonPost
          const kindRepost = postEhCatalogoAcomodacoes(catPost)
            ? 'acomodacoes'
            : postEhCatalogoAtrativos(catPost)
              ? 'atrativos'
              : postEhCatalogoServicos(catPost)
                ? 'servicos'
                : postEhCatalogoCardapio(catPost)
                  ? 'cardapio'
                  : 'produtos'
          /** Doador = quem republicou (autor do post curtido), não a empresa do catálogo. */
          const likedPost = post ?? canonPost
          const donoRepost = resolverDonoPostAtividade(likedPost, r.usuario_id)
          const donorRepost = propsDonorDeCurtida({
            usuario_dono_id: donoRepost.usuario_id,
            empresa_dono_id: donoRepost.empresa_id,
            donor_tipo: donoRepost.donor_tipo,
          })
          return (
            <AtividadeCatalogo
              key={r.id}
              variante="curtiu_repost"
              kind={kindRepost}
              interactorUsername={inter?.username ?? 'usuario'}
              interactorFoto={inter?.foto_perfil_url ?? null}
              donorUsername={donorRepost.donorUsername}
              hrefInteractor={hrefI}
              hrefDonor={donorRepost.hrefDonor}
              postId={postIdExibir}
              produtos={produtosSnapCatalogoPost(catPost)}
              empresaId={empresaIdCatalogoPost(catPost)}
              empresaNome={donorRepost.donorUsername}
              tempoInteracao={formatarDataAtividades(r.created_at)}
              modoMinhaConta={modoMinhaConta}
              mostrarBotaoCatalogo={false}
              {...propsInteractor(inter)}
              donorVerificado={donorRepost.donorVerificado}
              donorVerificadoTipo={donorRepost.donorVerificadoTipo}
            />
          )
        }
        const prevUrl = urlFotoPost(orig ?? canonPost)
        const prevTexto = orig?.texto != null ? String(orig.texto) : textoPost
        const tipoOrig = ((orig ?? canonPost)?.tipo ?? 'texto').toLowerCase()
        const previewTipo: 'foto' | 'texto' =
          tipoOrig === 'foto' || tipoOrig === 'misto' || (Boolean(prevUrl) && !prevTexto.trim())
            ? 'foto'
            : 'texto'

        return (
          <AtividadeCurtiuRepost
            key={r.id}
            interactorUsername={inter?.username ?? 'usuario'}
            interactorFoto={inter?.foto_perfil_url ?? null}
            donorUsername={donorProps.donorUsername}
            hrefInteractor={hrefI}
            hrefDonor={hrefD}
            postId={postIdExibir}
            previewTipo={previewTipo}
            previewUrl={prevUrl}
            previewTexto={prevTexto || textoPost}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            {...propsInteractor(inter)}
            donorVerificado={donorProps.donorVerificado}
            donorVerificadoTipo={donorProps.donorVerificadoTipo}
          />
        )
      }

      if (item.categoria === 'texto') {
        return (
          <AtividadeCurtiuPost
            key={r.id}
            interactorUsername={inter?.username ?? 'usuario'}
            interactorFoto={inter?.foto_perfil_url ?? null}
            donorUsername={donorProps.donorUsername}
            hrefInteractor={hrefI}
            hrefDonor={hrefD}
            texto={textoPost}
            postId={postIdExibir}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            {...propsInteractor(inter)}
            donorVerificado={donorProps.donorVerificado}
            donorVerificadoTipo={donorProps.donorVerificadoTipo}
          />
        )
      }

      console.warn('[Atividades][renderItem] curtiu_post_solo sem UI para categoria:', item.categoria, 'row id:', item.row?.id)
      return null
    }

    const r = item.row
    const ator = resolverPerfilInteractor(r)

    if (r.tipo === 'avaliou') {
      const ex = r.dados_extras ?? {}
      const empresaIdRaw =
        typeof ex.empresa_id === 'string' && ex.empresa_id.trim() !== ''
          ? ex.empresa_id.trim()
          : String(r.alvo_id ?? '').trim()
      const notaRaw = ex.nota
      const nota =
        typeof notaRaw === 'number'
          ? notaRaw
          : typeof notaRaw === 'string'
            ? Number(notaRaw)
            : 0
      const feedback =
        typeof ex.feedback === 'string' && ex.feedback.trim() !== '' ? String(ex.feedback).trimEnd() : null
      const empresaAvaliacao = empresaAvaliacaoMap[empresaIdRaw]
      const nomeEmpresa =
        empresaAvaliacao?.nome ??
        (minhaEmpresaAtividades && minhaEmpresaAtividades.id === empresaIdRaw
          ? minhaEmpresaAtividades.nome
          : minhaEmpresaAtividades?.nome ?? 'sua empresa')
      return (
        <AtividadeAvaliacao
          key={r.id}
          usuarioAtorId={r.autor_id}
          usernameAtor={ator?.username ?? 'usuario'}
          interactorFoto={ator?.foto_perfil_url ?? null}
          hrefAtor={hrefUsuario(r.autor_id)}
          nomeEmpresa={nomeEmpresa}
          empresaId={empresaIdRaw || (minhaEmpresaAtividades?.id ?? '')}
          empresaUsername={empresaAvaliacao?.username ?? ''}
          empresaFoto={empresaAvaliacao?.foto_url ?? null}
          nota={Number.isFinite(nota) ? nota : 0}
          feedback={feedback}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          {...propsAtor(ator)}
          empresaVerificada={Boolean(empresaAvaliacao?.verificado)}
        />
      )
    }

    if (r.tipo === 'curtiu_story') {
      const donor = perfilMap[r.usuario_id]
      const storyId = storyIdDeAtividadeCurtiu(r)
      const conteudoUrl = resolverConteudoUrlStoryAtividade(r, storyMetaMap)
      return (
        <AtividadeCurtiuStory
          key={r.id}
          interactorUsername={ator?.username ?? 'usuario'}
          interactorFoto={ator?.foto_perfil_url ?? null}
          donorUsername={donor?.username ?? 'usuario'}
          hrefInteractor={hrefPerfilInteractor(r)}
          hrefDonor={hrefUsuario(r.usuario_id)}
          conteudoUrl={conteudoUrl}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          onAbrirStory={storyId ? () => void carregarStoryPorId(storyId) : undefined}
          {...propsInteractor(ator)}
          {...propsDonor(donor)}
        />
      )
    }

    if (r.tipo === 'repostou_post') {
      const ex = r.dados_extras ?? {}
      const origId =
        typeof ex.post_original_id === 'string' && ex.post_original_id.trim() !== ''
          ? ex.post_original_id.trim()
          : postCanonicoId(postMetaMap, r.alvo_id) || String(r.alvo_id ?? '').trim()
      if (!origId) return null
      const post = postMetaCanonico(postMetaMap, r.alvo_id) ?? postMetaMap[origId] ?? null
      if (
        postEhCatalogoProdutos(post) ||
        postEhCatalogoProdutos(postMetaMap[origId]) ||
        postEhCatalogoCardapio(post) ||
        postEhCatalogoCardapio(postMetaMap[origId]) ||
        postEhCatalogoServicos(post) ||
        postEhCatalogoServicos(postMetaMap[origId]) ||
        postEhCatalogoAtrativos(post) ||
        postEhCatalogoAtrativos(postMetaMap[origId]) ||
        postEhCatalogoAcomodacoes(post) ||
        postEhCatalogoAcomodacoes(postMetaMap[origId])
      ) {
        const catPost =
          postEhCatalogoProdutos(post) ||
          postEhCatalogoCardapio(post) ||
          postEhCatalogoServicos(post) ||
          postEhCatalogoAtrativos(post) ||
          postEhCatalogoAcomodacoes(post)
            ? post
            : postMetaMap[origId]
        const kindRepost = postEhCatalogoAcomodacoes(catPost)
          ? 'acomodacoes'
          : postEhCatalogoAtrativos(catPost)
            ? 'atrativos'
            : postEhCatalogoServicos(catPost)
              ? 'servicos'
              : postEhCatalogoCardapio(catPost)
                ? 'cardapio'
                : 'produtos'
        const donoCat = resolverDonoPostAtividade(catPost, r.usuario_id)
        const donorCat = propsDonorDeCurtida({
          usuario_dono_id: donoCat.usuario_id,
          empresa_dono_id: donoCat.empresa_id,
          donor_tipo: donoCat.donor_tipo,
        })
        return (
          <AtividadeCatalogo
            key={r.id}
            variante="repostou"
            kind={kindRepost}
            interactorUsername={ator?.username ?? 'usuario'}
            interactorFoto={ator?.foto_perfil_url ?? null}
            donorUsername={donorCat.donorUsername}
            hrefInteractor={hrefPerfilInteractor(r)}
            hrefDonor={donorCat.hrefDonor}
            postId={origId}
            produtos={produtosSnapCatalogoPost(catPost)}
            empresaId={empresaIdCatalogoPost(catPost)}
            empresaNome={donorCat.donorUsername}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            mostrarBotaoCatalogo={false}
            {...propsInteractor(ator)}
            donorVerificado={donorCat.donorVerificado}
            donorVerificadoTipo={donorCat.donorVerificadoTipo}
          />
        )
      }
      const prevUrl =
        post?.foto_url != null && String(post.foto_url).trim() !== ''
          ? String(post.foto_url)
          : post?.conteudo_url != null && String(post.conteudo_url).trim() !== ''
            ? String(post.conteudo_url)
            : null
      const tipoOrig = String(post?.tipo ?? '').toLowerCase()
      const prevTexto = post?.texto != null ? String(post.texto) : ''
      const previewTipo: 'foto' | 'texto' =
        tipoOrig === 'foto' || tipoOrig === 'misto' || (Boolean(prevUrl) && !prevTexto.trim())
          ? 'foto'
          : 'texto'
      return (
        <AtividadeRepostouPost
          key={r.id}
          interactorUsername={ator?.username ?? 'usuario'}
          interactorFoto={ator?.foto_perfil_url ?? null}
          hrefInteractor={hrefPerfilInteractor(r)}
          postId={origId}
          previewUrl={prevUrl}
          previewTexto={prevTexto}
          previewTipo={previewTipo}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          {...propsInteractor(ator)}
        />
      )
    }

    if (r.tipo === 'repostou_story') {
      const ex = r.dados_extras ?? {}
      const storyId =
        typeof ex.story_id === 'string' && ex.story_id.trim() !== ''
          ? ex.story_id.trim()
          : String(r.alvo_id ?? '').trim()
      if (!storyId) return null
      const originalAuthorId =
        typeof ex.autor_original_id === 'string' && ex.autor_original_id.trim() !== ''
          ? ex.autor_original_id.trim()
          : r.usuario_id
      const donor = perfilMap[originalAuthorId]
      const reposterUsername =
        normalizarUsernameAtividade(
          typeof ex.autor_username === 'string' ? ex.autor_username : ator?.username
        ) || 'usuario'
      const originalUsername = resolverUsernameOriginalRepostStory(ex, donor?.username ?? '')
      const conteudoUrl = resolverConteudoUrlStoryAtividade(r, storyMetaMap)
      return (
        <AtividadeRepostouStory
          key={r.id}
          reposterUsername={reposterUsername}
          reposterFoto={ator?.foto_perfil_url ?? null}
          hrefReposter={hrefPerfilInteractor(r)}
          originalUsername={originalUsername}
          hrefOriginal={hrefUsuario(originalAuthorId)}
          conteudoUrl={conteudoUrl}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          euRepostei={Boolean(meuId && r.autor_id === meuId)}
          onAbrirStory={() => void carregarStoryPorId(storyId)}
          {...propsReposter(ator)}
          {...propsOriginal(donor)}
        />
      )
    }

    if (r.tipo === 'curtiu_comentario') {
      const ex = r.dados_extras ?? {}
      const postId = typeof ex.post_id === 'string' ? ex.post_id : ''
      const texto = String(ex.texto ?? '')
      if (!texto.trim()) return null
      const donorId = r.usuario_id
      const donor = perfilMap[donorId]
      return (
        <AtividadeCurtiuComentario
          key={r.id}
          usernameAtor={ator?.username ?? 'usuario'}
          interactorFoto={ator?.foto_perfil_url ?? null}
          usernameDono={donor?.username ?? 'usuario'}
          hrefInteractor={hrefPerfilInteractor(r)}
          hrefDono={hrefUsuario(donorId)}
          textoComentario={texto}
          postId={postId || r.alvo_id}
          comentarioId={r.alvo_id}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          {...propsInteractor(ator)}
          {...propsDonor(donor)}
        />
      )
    }

    if (r.tipo === 'comentou') {
      const ex = r.dados_extras ?? {}
      const texto = String(ex.texto ?? '')
      if (!texto.trim()) return null
      const postId = typeof ex.post_id === 'string' ? ex.post_id : r.alvo_id
      const comentarioId = typeof ex.comentario_id === 'string' ? ex.comentario_id : null
      const pm = postMetaMap[postId] ?? postMetaCanonico(postMetaMap, postId)
      if (
        postEhCatalogoProdutos(pm) ||
        postEhCatalogoCardapio(pm) ||
        postEhCatalogoServicos(pm) ||
        postEhCatalogoAtrativos(pm) ||
        postEhCatalogoAcomodacoes(pm)
      ) {
        const donoCat = resolverDonoPostAtividade(pm, r.usuario_id)
        const donorCat = propsDonorDeCurtida({
          usuario_dono_id: donoCat.usuario_id,
          empresa_dono_id: donoCat.empresa_id,
          donor_tipo: donoCat.donor_tipo,
        })
        const kindComent = postEhCatalogoAcomodacoes(pm)
          ? 'acomodacoes'
          : postEhCatalogoAtrativos(pm)
            ? 'atrativos'
            : postEhCatalogoServicos(pm)
              ? 'servicos'
              : postEhCatalogoCardapio(pm)
                ? 'cardapio'
                : 'produtos'
        return (
          <AtividadeCatalogo
            key={r.id}
            variante="comentou"
            kind={kindComent}
            interactorUsername={ator?.username ?? 'usuario'}
            interactorFoto={ator?.foto_perfil_url ?? null}
            donorUsername={donorCat.donorUsername}
            hrefInteractor={hrefPerfilInteractor(r)}
            hrefDonor={donorCat.hrefDonor}
            postId={postId}
            produtos={produtosSnapCatalogoPost(pm)}
            empresaId={empresaIdCatalogoPost(pm)}
            empresaNome={donorCat.donorUsername}
            textoComentario={texto}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            mostrarBotaoCatalogo={false}
            {...propsInteractor(ator)}
            donorVerificado={donorCat.donorVerificado}
            donorVerificadoTipo={donorCat.donorVerificadoTipo}
          />
        )
      }
      const t = (pm?.tipo ?? 'texto').toLowerCase()
      if (t === 'avaliacao') {
        const rawMeta = pm?.avaliacao_meta
        const meta =
          rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
            ? { ...(rawMeta as Record<string, unknown>) }
            : null
        if (meta && typeof meta.comentario === 'string' && meta.feedback == null) {
          meta.feedback = meta.comentario
        }
        const empresaIdAvaliacao =
          meta?.empresa_id != null && String(meta.empresa_id).trim() !== ''
            ? String(meta.empresa_id).trim()
            : ''
        const empresaAvaliacaoComentou = empresaIdAvaliacao
          ? empresaAvaliacaoMap[empresaIdAvaliacao]
          : undefined
        const donorIdAv = r.usuario_id
        const donorAv = perfilMap[donorIdAv]
        return (
          <AtividadeComentouAvaliacao
            key={r.id}
            usernameAtor={ator?.username ?? 'usuario'}
            interactorFoto={ator?.foto_perfil_url ?? null}
            usernameDono={donorAv?.username ?? 'usuario'}
            {...propsAtor(ator)}
            {...propsDono(donorAv)}
            hrefInteractor={hrefPerfilInteractor(r)}
            hrefDono={hrefUsuario(donorIdAv)}
            textoComentario={texto}
            postId={postId}
            comentarioId={comentarioId}
            meta={meta}
            tempoInteracao={formatarDataAtividades(r.created_at)}
            modoMinhaConta={modoMinhaConta}
            empresaUsername={empresaAvaliacaoComentou?.username ?? ''}
            hrefEmpresa={
              empresaIdAvaliacao ? `/empresa/${encodeURIComponent(empresaIdAvaliacao)}` : ''
            }
            empresaVerificada={Boolean(empresaAvaliacaoComentou?.verificado)}
            empresaFoto={empresaAvaliacaoComentou?.foto_url ?? null}
          />
        )
      }
      const emFoto =
        t === 'foto' ||
        t === 'misto' ||
        (Boolean(urlFotoPost(pm)) && !(pm?.texto != null && String(pm.texto).trim()))
      const donorId = r.usuario_id
      const donor = perfilMap[donorId]
      return (
        <AtividadeComentario
          key={r.id}
          usernameAtor={ator?.username ?? 'usuario'}
          interactorFoto={ator?.foto_perfil_url ?? null}
          usernameDono={donor?.username ?? 'usuario'}
          {...propsAtor(ator)}
          {...propsDono(donor)}
          hrefInteractor={hrefPerfilInteractor(r)}
          hrefDono={hrefUsuario(donorId)}
          emFoto={emFoto}
          textoComentario={texto}
          postId={postId}
          comentarioId={comentarioId}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
        />
      )
    }

    if (r.tipo === 'marcou_empresa_foto') {
      const ex = r.dados_extras ?? {}
      const postId =
        typeof ex.post_id === 'string' && ex.post_id.trim() !== ''
          ? ex.post_id.trim()
          : String(r.alvo_id ?? '').trim()
      if (!postId) return null
      const autorId =
        typeof ex.autor_id === 'string' && ex.autor_id.trim() !== '' ? ex.autor_id.trim() : r.autor_id
      const autorPerfil = perfilMap[autorId] ?? ator
      const autorUsername =
        typeof ex.autor_username === 'string' && ex.autor_username.trim() !== ''
          ? ex.autor_username.trim().replace(/^@+/, '')
          : (autorPerfil?.username ?? 'usuario')
      const fromExtras =
        typeof ex.conteudo_url === 'string' && ex.conteudo_url.trim() !== '' ? ex.conteudo_url.trim() : null
      const fotoUrl = fromExtras || urlFotoPost(postMetaMap[postId])
      return (
        <AtividadeMarcouEmpresaFoto
          key={r.id}
          autorUsername={autorUsername}
          autorFoto={autorPerfil?.foto_perfil_url ?? null}
          hrefAutor={hrefUsuario(autorId)}
          postId={postId}
          fotoUrl={fotoUrl}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          {...propsAtor(autorPerfil)}
        />
      )
    }

    if (r.tipo === 'marcou_em_story') {
      const ex = r.dados_extras ?? {}
      const storyId =
        typeof ex.story_id === 'string' && ex.story_id.trim() !== ''
          ? ex.story_id.trim()
          : String(r.alvo_id ?? '').trim()
      if (!storyId) return null
      const autorId =
        typeof ex.autor_id === 'string' && ex.autor_id.trim() !== '' ? ex.autor_id.trim() : r.autor_id
      const autorPerfil = perfilMap[autorId] ?? ator
      const autorUsername =
        typeof ex.autor_username === 'string' && ex.autor_username.trim() !== ''
          ? ex.autor_username.trim().replace(/^@+/, '')
          : (autorPerfil?.username ?? 'usuario')
      const conteudoUrl = resolverConteudoUrlStoryAtividade(r, storyMetaMap)
      return (
        <div key={r.id} className="grid min-w-0 grid-cols-[2.5rem_1fr] items-start gap-x-2 text-sm text-gray-800">
          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              onClick={() => router.push(hrefUsuario(autorId))}
              className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-gray-100"
              aria-label={`Perfil de @${autorUsername}`}
            >
              <AvatarImage src={autorPerfil?.foto_perfil_url ?? null} alt="" fill className="object-cover" sizes="40px" />
            </button>
            <span className="max-w-[2.5rem] text-center text-[10px] leading-tight text-gray-500">
              {formatarDataAtividades(r.created_at)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void carregarStoryPorId(storyId)}
            className="flex min-w-0 items-center gap-3 rounded-xl p-1 text-left transition hover:bg-gray-100"
          >
            <span className="min-w-0 flex-1">
              <span className="text-sm leading-snug text-gray-800">
                <UsuarioHandleVerificado
                  username={autorUsername}
                  {...propsAtor(autorPerfil)}
                  onClick={() => router.push(hrefUsuario(autorId))}
                />{' '}
                marcou você em um story.
              </span>
            </span>
            {conteudoUrl ? (
              <span className="relative h-12 w-9 shrink-0 overflow-hidden rounded-md bg-gray-100">
                <AvatarImage src={conteudoUrl} alt="" fill className="object-cover" sizes="36px" />
              </span>
            ) : null}
          </button>
        </div>
      )
    }

    if (r.tipo === 'seguiu_empresa') {
      const ex = r.dados_extras ?? {}
      const seguidorId = typeof ex.seguidor_id === 'string' ? ex.seguidor_id : r.autor_id
      const empresaIdStr =
        typeof ex.empresa_id === 'string' ? ex.empresa_id : typeof r.alvo_id === 'string' ? r.alvo_id : ''
      const usernameSeg =
        typeof ex.seguidor_username === 'string' && ex.seguidor_username.trim() !== ''
          ? ex.seguidor_username.trim()
          : (perfilMap[seguidorId]?.username ?? 'usuario')
      const usernameEmp =
        typeof ex.empresa_username === 'string' && ex.empresa_username.trim() !== ''
          ? ex.empresa_username.trim()
          : 'empresa'
      const uSeg = perfilMap[seguidorId]
      const empAv = empresaIdStr ? empresaAvaliacaoMap[empresaIdStr] : null
      return (
        <AtividadeSeguidor
          key={r.id}
          seguidorUsuarioId={seguidorId}
          usernameSeguidor={usernameSeg}
          seguidorFoto={uSeg?.foto_perfil_url ?? null}
          hrefSeguidor={hrefUsuario(seguidorId)}
          usernameSeguido={usernameEmp}
          seguidoUsuarioId={empresaIdStr || seguidorId}
          seguidoTipo="empresa"
          empresaId={empresaIdStr || null}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          meuUsuarioId={meuId}
          {...propsSeguidor(uSeg)}
          seguidoVerificado={Boolean(empAv?.verificado)}
          seguidoVerificadoTipo="empresa"
        />
      )
    }

    if (r.tipo === 'seguiu') {
      const ex = r.dados_extras ?? {}
      const seguidorId = typeof ex.seguidor_id === 'string' ? ex.seguidor_id : r.autor_id
      const seguidoId = typeof ex.seguido_id === 'string' ? ex.seguido_id : r.usuario_id
      const seguidoTipo = typeof ex.seguido_tipo === 'string' ? ex.seguido_tipo : 'turista'
      const uSeg = resolverPerfilInteractor(r)
      const uAlvo = perfilMap[seguidoId]
      const empresaIdExtra =
        ex && typeof ex === 'object' && typeof (ex as Record<string, unknown>).empresa_id === 'string'
          ? String((ex as Record<string, unknown>).empresa_id).trim()
          : ''
      const empId =
        seguidoTipo === 'empresa'
          ? (empresaIdExtra !== '' ? empresaIdExtra : seguidoEmpresaMap[seguidoId] ?? null)
          : null
      const empAv = empId ? empresaAvaliacaoMap[empId] : null
      const seguidoProps =
        seguidoTipo === 'empresa'
          ? { seguidoVerificado: Boolean(empAv?.verificado ?? uAlvo?.verificado), seguidoVerificadoTipo: 'empresa' as const }
          : propsSeguido(uAlvo)
      return (
        <AtividadeSeguidor
          key={r.id}
          seguidorUsuarioId={seguidorId}
          usernameSeguidor={uSeg?.username ?? 'usuario'}
          seguidorFoto={uSeg?.foto_perfil_url ?? null}
          hrefSeguidor={hrefPerfilInteractor(r)}
          usernameSeguido={uAlvo?.username ?? 'usuario'}
          seguidoUsuarioId={seguidoId}
          seguidoTipo={seguidoTipo}
          empresaId={empId}
          tempoInteracao={formatarDataAtividades(r.created_at)}
          modoMinhaConta={modoMinhaConta}
          meuUsuarioId={meuId}
          {...propsSeguidor(uSeg)}
          {...seguidoProps}
        />
      )
    }

    if (process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.warn('[Atividades][renderItem] tipo sem UI:', r.tipo, 'id:', r.id)
    }
    return null
  }

  if (carregando || !dualModoPronto || !ecoCarregou) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-400">Carregando atividades…</p>
      </div>
    )
  }

  if (!meuId) {
    return (
      <div className="p-6 pb-24">
        <p className="text-gray-600">Entre na sua conta para ver as atividades.</p>
        <Link href="/login" className="mt-4 inline-block text-[#0097b2]">
          Ir para o login
        </Link>
      </div>
    )
  }

  const contaEmpresaPura = meuRole === 'empresa'
  const tabEmpresaCls = (ativo: boolean) =>
    `flex min-w-0 flex-1 items-center justify-center border-b-[3px] py-3 text-center text-sm font-semibold tracking-wide transition-colors sm:text-base ${
      ativo ? 'border-[#0097b2] text-[#0097b2]' : 'border-transparent text-gray-500'
    }`

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {contaEmpresaPura ? (
        <div className="sticky top-0 z-40 border-b border-gray-200 bg-white pt-safe">
          <div className="flex w-full">
            <button
              type="button"
              className={tabEmpresaCls(abaEmpresa === 'atividades')}
              onClick={() => {
                setAbaEmpresa('atividades')
                window.scrollTo(0, 0)
              }}
            >
              ATIVIDADES
            </button>
            <button
              type="button"
              className={tabEmpresaCls(abaEmpresa === 'feed')}
              onClick={() => {
                setAbaEmpresa('feed')
                window.scrollTo(0, 0)
              }}
            >
              FEED
            </button>
          </div>
        </div>
      ) : null}

      {contaEmpresaPura && abaEmpresa === 'feed' ? (
        <FeedSocialEmbedded />
      ) : (
      <>
      <header
        className={
          contaEmpresaPura
            ? 'sticky z-30 overflow-visible border-b border-gray-200 bg-[#f5f5f5] px-3 pb-2 shadow-sm sm:px-4 sm:pb-3'
            : 'sticky top-0 z-30 overflow-visible border-b border-white/20 bg-[#0097b2] px-3 pb-2 pt-safe shadow-sm sm:px-4 sm:pb-3'
        }
        style={
          contaEmpresaPura
            ? { top: 'calc(var(--app-sat, env(safe-area-inset-top, 0px)) + 3.25rem)' }
            : undefined
        }
      >
        <div className="relative" ref={dropdownRef}>
          <div className="relative flex min-h-[3rem] w-full items-center sm:min-h-[3.35rem]">
            <div
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-10 transition-[opacity,transform] duration-300 ease-out ${
                pesquisaAberta ? '-translate-x-full opacity-0' : 'translate-x-0 opacity-100'
              }`}
              aria-hidden={pesquisaAberta}
            >
              <h1
                className={`text-lg font-bold tracking-tight sm:text-xl ${
                  contaEmpresaPura ? 'text-[#0097b2]' : 'text-white'
                }`}
              >
                {contaEmpresaPura ? 'INTERAÇÕES' : 'ATIVIDADES'}
              </h1>
              <p
                className={`text-center text-xs font-medium leading-tight sm:text-sm ${
                  contaEmpresaPura ? 'text-[#0097b2]' : 'text-white/90'
                }`}
              >
                {contaEmpresaPura
                  ? 'na minha conta'
                  : somenteMinhaContaEmpresa
                    ? 'Minha Conta'
                    : 'Atividades recentes'}
              </p>
            </div>
            <div className="relative z-10 flex min-w-0 flex-1 items-center justify-end gap-2">
            <div
              className={`flex min-w-0 justify-end overflow-hidden transition-[max-width,opacity] duration-300 ease-out ${
                pesquisaAberta ? 'max-w-full flex-1 opacity-100' : 'max-w-0 flex-none opacity-0'
              }`}
            >
              <div className="ml-auto flex w-full min-w-0 max-w-full items-center gap-2 rounded-xl border border-white/60 bg-white px-3 py-1.5 shadow-sm sm:py-2">
                <Search className="pointer-events-none h-5 w-5 shrink-0 text-[#0097b2]" strokeWidth={2.25} aria-hidden />
                <input
                  ref={inputRef}
                  type="search"
                  tabIndex={pesquisaAberta ? 0 : -1}
                  placeholder="Pesquisar usuário por @ ou nome..."
                  className="min-w-0 flex-1 border-0 bg-transparent py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-0"
                  enterKeyHint="search"
                  value={termoBusca}
                  onChange={(e) => setTermoBusca(e.target.value)}
                  onBlur={(e) => {
                    const valor = e.currentTarget.value.trim()
                    window.requestAnimationFrame(() => {
                      window.requestAnimationFrame(() => {
                        const a = document.activeElement
                        if (dropdownRef.current?.contains(a)) return
                        if (!valor) setPesquisaAberta(false)
                      })
                    })
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      fecharPesquisa()
                    }
                  }}
                  aria-label="Pesquisar usuários"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
                {buscando ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#0097b2]" aria-label="Buscando" /> : null}
              </div>
            </div>
            <button
              type="button"
              className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/95 text-[#0097b2] shadow-sm transition hover:bg-white focus:outline-none focus-visible:ring-2 ${
                contaEmpresaPura
                  ? 'ring-1 ring-gray-200 focus-visible:ring-[#0097b2]/40'
                  : 'ring-1 ring-white/40 focus-visible:ring-white/80'
              }`}
              aria-label={pesquisaAberta ? 'Fechar pesquisa' : 'Abrir pesquisa de usuários'}
              aria-expanded={pesquisaAberta}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (pesquisaAberta) {
                  fecharPesquisa()
                  return
                }
                setPesquisaAberta(true)
                const focar = () => inputRef.current?.focus()
                window.requestAnimationFrame(() => {
                  window.requestAnimationFrame(focar)
                })
              }}
            >
              <Search className="h-5 w-5" strokeWidth={2.25} aria-hidden />
            </button>
            </div>
          </div>

          {pesquisaAberta && resultadosBusca.length > 0 ? (
            <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {resultadosBusca.map((u) => {
                const nome = u.nome ?? 'Usuário'
                const username = (u.username ?? '').trim() || 'usuario'
                return (
                  <button
                    key={`${u.tipo}-${u.usuario_id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectUser(u)}
                    className="flex w-full items-center gap-3 border-b border-gray-100 p-3 text-left hover:bg-gray-50 last:border-0"
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-gray-200">
                      {u.foto_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={u.foto_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-gray-500">
                          {nome.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-gray-900">{nome}</div>
                      <div className="truncate text-xs text-gray-500">@{username}</div>
                    </div>
                    <span className="text-[11px] font-semibold text-gray-400">{u.tipo}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
          {pesquisaAberta &&
          termoBusca.trim().replace(/^@+/, '').length >= 2 &&
          !buscando &&
          resultadosBusca.length === 0 &&
          erroBusca ? (
            <div
              className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-red-200 bg-white p-4 text-center text-sm text-red-600 shadow-lg"
              role="alert"
            >
              {erroBusca}
            </div>
          ) : null}
          {pesquisaAberta &&
          termoBusca.trim().replace(/^@+/, '').length >= 2 &&
          !buscando &&
          resultadosBusca.length === 0 &&
          !erroBusca ? (
            <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-lg">
              Nenhum usuário encontrado para &ldquo;{termoBusca.trim()}&rdquo;.
            </div>
          ) : null}
        </div>
      </header>

      <AbasAtividades
        aba={aba}
        onAba={onAba}
        somenteMinhaConta={somenteMinhaContaEmpresa}
      />

      <div
        className="px-4 pb-3 pt-3"
        onTouchStart={onTouchStartAtividades}
        onTouchMove={onTouchMoveAtividades}
        onTouchEnd={onTouchEndAtividades}
        onPointerDown={onPointerDownAtividades}
        onPointerMove={onPointerMoveAtividades}
        onPointerUp={onPointerUpAtividades}
      >
        {aba === 'amigos' && erroAmigos ? (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            Não foi possível carregar a aba Seguindo: {erroAmigos}
          </div>
        ) : null}
        {itensAgrupados.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">
            {somenteMinhaContaEmpresa
              ? 'Nenhuma interação na página da empresa ainda.'
              : aba === 'amigos' && qtdSeguindoRede === 0
                ? 'Aqui aparecem as interações das empresas da região. Siga turistas e profissionais nos perfis deles para acompanhar também as atividades deles.'
                : 'Nenhuma atividade por aqui ainda.'}
          </p>
        ) : (
          <div className="flex flex-col gap-6">
            {itensAgrupados.map((it: (typeof itensAgrupados)[number], i: number) => {
              const rowKey =
                it.kind === 'curtiu_post_fotos'
                  ? `cf-${it.persona_key}-${it.usuario_dono_id}-${it.created_at}`
                  : it.kind === 'curtiu_post_fotos_multi'
                    ? `cfm-${it.persona_key}-${it.created_at}`
                  : it.kind === 'curtiu_post_solo'
                    ? it.row.id
                    : `row-${it.row.id}`
              const conteudo = renderItem(it, i)
              if (!conteudo) return null
              return (
                <div key={rowKey} className="min-w-0">
                  {conteudo}
                </div>
              )
            })}
          </div>
        )}
        {(aba === 'amigos' ? temMaisAmigos : temMaisMinha) ? (
          <div
            ref={sentinelRef}
            className="h-8 w-full shrink-0"
            aria-hidden
            data-atividades-sentinel
          />
        ) : null}
        {carregandoMais ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-[#0097b2]" aria-label="Carregando mais atividades" />
          </div>
        ) : null}
      </div>
      {storyModal ? (
        <StoryViewer
          story={storyModal}
          userEmail={meuEmail}
          meuUsuarioId={meuId}
          storyQueueLength={1}
          storyQueueIndex={0}
          onFechar={() => setStoryModal(null)}
        />
      ) : null}
      </>
      )}
    </div>
  )
}

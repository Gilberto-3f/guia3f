'use client'

import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { usePathname, useSearchParams, useRouter as useNextRouter } from 'next/navigation'
import Image from 'next/image'
import { useRouter } from '@/i18n/navigation'
import { Camera, FileText, Images, MapPin, Ratio, Search, Video, X } from 'lucide-react'
import CriarFotoDreamBackdrop from '@/components/feed/CriarFotoDreamBackdrop'
import CriarPostRecorteMovel from '@/components/feed/CriarPostRecorteMovel'
import LoadingOverlay from '@/components/LoadingOverlay'
import PopupAvisoBloqueioConta from '@/components/PopupAvisoBloqueioConta'
import { supabase } from '@/lib/supabase'
import { useGateFeedSocial } from '@/lib/useGateFeedSocial'
import { obterUrlPosPublicacaoEmpresa } from '@/lib/redirecionamentoPosPublicacaoEmpresa'
import { salvarDraftAgendamento, urlRetornoAgendamento } from '@/lib/agendamentoConteudoDraft'
import { uploadMidiaAgendada } from '@/lib/agendamentoUpload'
import { getCroppedImageBlob, type PixelCrop } from '@/lib/cropImage'
import { useAnfitriaoModo } from '@/context/AnfitriaoModoContext'
import { useGuiaModo } from '@/context/GuiaModoContext'
import { useVanModo } from '@/context/VanModoContext'
import { useProfissionalGate } from '@/context/ProfissionalGateContext'
import { profissionalOperaComoEmpresaHospedagem } from '@/lib/anfitriaoDualMode'
import { profissionalOperaComoEmpresaAgencia } from '@/lib/guiaDualMode'
import { profissionalOperaComoEmpresaAgenciaVan } from '@/lib/vanDualMode'
import AvatarImage from '@/components/AvatarImage'
import {
  buscarEmpresasParaMarcacaoFoto,
  type EmpresaMarcadaBusca,
} from '@/lib/marcacaoEmpresaPost'
import {
  VIDEO_REEL_MAX_BYTES,
  VIDEO_REEL_MAX_SEGUNDOS,
  capturarCapaVideo,
  extensaoVideoReel,
  lerDuracaoVideoSegundos,
  videoReelAceito,
} from '@/lib/videoReelPublicacao'

type Aba = 'foto' | 'texto' | 'video'

type FormatoFoto = 'portrait' | 'square' | 'landscape'

const FORMATOS: Record<
  FormatoFoto,
  { label: string; w: number; h: number; aspect: number; miniAspectClass: string }
> = {
  portrait: { label: 'Retrato', w: 1080, h: 1350, aspect: 4 / 5, miniAspectClass: 'aspect-[4/5] w-6' },
  square: { label: 'Quadrada', w: 1080, h: 1080, aspect: 1, miniAspectClass: 'aspect-square w-7' },
  landscape: {
    label: 'Paisagem',
    w: 1080,
    h: 566,
    aspect: 1080 / 566,
    miniAspectClass: 'aspect-video w-9 max-w-[2.5rem]',
  },
}

function tabCls(ativo: boolean) {
  return `flex-1 py-3 text-center text-sm font-bold tracking-wide transition-colors ${
    ativo ? 'border-b-[3px] border-[#0097b2] text-[#0097b2]' : 'border-b-[3px] border-transparent text-[#0097b2]/55'
  }`
}

/** Padrão: FOTO. `?aba=texto` ou `?aba=video`. */
function daUrlParaAba(sp: ReturnType<typeof useSearchParams>): Aba {
  const raw = sp.get('aba')
  if (raw === 'texto') return 'texto'
  if (raw === 'video') return 'video'
  return 'foto'
}

/** Reserva espaço para a `BottomBar` fixa (`pb-14` ≈ 3.5rem) no painel TEXTO. */
const ALTURA_BARRA_INFERIOR_APP_PX = 56

/** Galeria 2×2 em `/public/triple-frontier` (ficheiros 1, 2 e 4 substituídos por imagens temáticas; 3 mantém culinária). */
const INSPIRACAO_TRIPLA = [
  { src: '/triple-frontier/cataratas.jpg', alt: 'Cataratas do Iguaçu' },
  { src: '/triple-frontier/ponte-amizade.jpg', alt: 'Ponte da Amizade — fronteira entre Brasil e Paraguai' },
  { src: '/triple-frontier/culinaria-brasileira.jpg', alt: 'Culinária brasileira' },
  { src: '/triple-frontier/arara.jpg', alt: 'Arara-vermelha — fauna da região' },
] as const

function CriarPublicacaoPageInner() {
  const router = useRouter()
  const nextRouter = useNextRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const agendarCardKey = searchParams.get('agendar')
  const {
    podeInteragirFeedSocial,
    avisarBloqueioFeed,
    avisoFeedAberto,
    fecharAvisoBloqueioFeed,
    mensagemBloqueioFeed,
    tituloBloqueioFeed,
    loading: gateFeedLoading,
  } = useGateFeedSocial()
  const { ehAnfitriao, modo: modoAnfitriao, empresaHospedagemId, empresaHospedagemLiberada } = useAnfitriaoModo()
  const {
    ehGuia,
    modoEfetivo: modoGuiaEfetivo,
    empresaAgenciaId,
    empresaAgenciaLiberada,
  } = useGuiaModo()
  const {
    ehVan,
    modoEfetivo: modoVanEfetivo,
    empresaAgenciaVanId,
    empresaAgenciaVanLiberada,
  } = useVanModo()
  const { userRole } = useProfissionalGate()
  const roleUsuario = userRole != null ? String(userRole) : 'turista'
  const publicarComoEmpresa = useMemo(
    () =>
      profissionalOperaComoEmpresaHospedagem(
        roleUsuario,
        ehAnfitriao,
        modoAnfitriao,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      ) ||
      profissionalOperaComoEmpresaAgencia(
        roleUsuario,
        ehGuia,
        modoGuiaEfetivo,
        empresaAgenciaId,
        empresaAgenciaLiberada,
      ) ||
      profissionalOperaComoEmpresaAgenciaVan(
        roleUsuario,
        ehVan,
        modoVanEfetivo,
        empresaAgenciaVanId,
        empresaAgenciaVanLiberada,
      ) ||
      roleUsuario === 'empresa',
    [
      roleUsuario,
      ehAnfitriao,
      modoAnfitriao,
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
  const podeMarcarEmpresa = !publicarComoEmpresa

  useEffect(() => {
    if (gateFeedLoading) return
    if (!podeInteragirFeedSocial) {
      avisarBloqueioFeed()
      router.replace('/feed')
    }
  }, [gateFeedLoading, podeInteragirFeedSocial, avisarBloqueioFeed, router])
  const [aba, setAba] = useState<Aba>(() => {
    if (typeof window === 'undefined') return 'foto'
    const raw = new URLSearchParams(window.location.search).get('aba')
    if (raw === 'texto') return 'texto'
    if (raw === 'video') return 'video'
    return 'foto'
  })

  const sincronizarUrlComAba = useCallback(
    (next: Aba) => {
      const params = new URLSearchParams(searchParams.toString())
      if (next === 'texto') params.set('aba', 'texto')
      else if (next === 'video') params.set('aba', 'video')
      else params.delete('aba')
      const qs = params.toString()
      nextRouter.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [pathname, searchParams, nextRouter]
  )

  /** Só aplica `aba` a partir da URL quando `?aba=` muda de facto (evita resets por re-render do `searchParams`). */
  const ultimoParamAbaRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    const raw = searchParams.get('aba')
    const chave = raw ?? ''
    if (ultimoParamAbaRef.current === chave) return
    ultimoParamAbaRef.current = chave
    setAba(daUrlParaAba(searchParams))
  }, [searchParams])

  /**
   * iOS: ao fechar o seletor de fotos, um toque residual pode acionar o botão da aba TEXTO.
   * Bloqueia `irParaTexto` por um instante após abrir o `<input type="file">`.
   */
  const ignorarIrParaTextoAteRef = useRef(0)

  const irParaFoto = useCallback(() => {
    flushSync(() => setAba('foto'))
    sincronizarUrlComAba('foto')
    queueMicrotask(() => {
      navegandoParaFotoRef.current = false
    })
  }, [sincronizarUrlComAba])

  useEffect(() => {
    if (!agendarCardKey) return
    if (aba !== 'foto') irParaFoto()
  }, [agendarCardKey, aba, irParaFoto])

  const irParaVideo = useCallback(() => {
    if (performance.now() < ignorarIrParaTextoAteRef.current) return
    flushSync(() => setAba('video'))
    sincronizarUrlComAba('video')
  }, [sincronizarUrlComAba])

  const irParaTexto = useCallback(() => {
    if (performance.now() < ignorarIrParaTextoAteRef.current) return
    flushSync(() => setAba('texto'))
    sincronizarUrlComAba('texto')
    const el = textareaTextoRef.current
    if (el) {
      el.readOnly = false
      el.focus({ preventScroll: true })
      try {
        const len = el.value.length
        el.setSelectionRange(len, len)
      } catch {
        /* noop */
      }
    }
  }, [sincronizarUrlComAba])

  const [videoArquivo, setVideoArquivo] = useState<File | null>(null)
  const [videoPreview, setVideoPreview] = useState<string | null>(null)
  const [videoDuracao, setVideoDuracao] = useState<number | null>(null)
  const [texto, setTexto] = useState('')
  const [fotoPreview, setFotoPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMsg, setLoadingMsg] = useState('Publicando…')
  const [loadingInicioMs, setLoadingInicioMs] = useState<number | null>(null)
  /** `null` até o utilizador escolher explicitamente (regra do botão Publicar). */
  const [formatoFoto, setFormatoFoto] = useState<FormatoFoto | null>(null)
  const [painelFormato, setPainelFormato] = useState(false)
  const [painelDescricao, setPainelDescricao] = useState(false)
  const [painelMarcacao, setPainelMarcacao] = useState(false)
  const [empresaMarcada, setEmpresaMarcada] = useState<EmpresaMarcadaBusca | null>(null)
  const [termoMarcacao, setTermoMarcacao] = useState('')
  const [buscandoMarcacao, setBuscandoMarcacao] = useState(false)
  const [resultadosMarcacao, setResultadosMarcacao] = useState<EmpresaMarcadaBusca[]>([])
  /** Tremer uma vez no botão Formato ao carregar nova foto (só com `animate-criar-formato-shake-once` no CSS). */
  const [tremerBotaoFormato, setTremerBotaoFormato] = useState(false)
  const [pixelCrop, setPixelCrop] = useState<PixelCrop | null>(null)
  const [textoLayout, setTextoLayout] = useState<{ top: number; height: number } | null>(null)
  /** Sincronizado com `guia-criar-keyboard`: quando a barra some, o painel TEXTO pode usar toda a altura útil. */
  const [barraInferiorOculta, setBarraInferiorOculta] = useState(false)

  useEffect(() => {
    if (!painelMarcacao || !podeMarcarEmpresa) return
    const termo = termoMarcacao.trim()
    if (termo.length < 2) {
      setResultadosMarcacao([])
      setBuscandoMarcacao(false)
      return
    }
    let cancel = false
    const t = window.setTimeout(() => {
      void (async () => {
        setBuscandoMarcacao(true)
        const rows = await buscarEmpresasParaMarcacaoFoto(supabase, termo)
        if (cancel) return
        setResultadosMarcacao(rows)
        setBuscandoMarcacao(false)
      })()
    }, 250)
    return () => {
      cancel = true
      window.clearTimeout(t)
    }
  }, [painelMarcacao, termoMarcacao, podeMarcarEmpresa])

  const abaRef = useRef<Aba>(aba)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const publicarTextoBarRef = useRef<HTMLDivElement | null>(null)
  const navegandoParaFotoRef = useRef(false)
  /** Fototeca / galeria (sem `capture`); no iOS o seletor nativo reúne outras origens. */
  const inputFototecaRef = useRef<HTMLInputElement | null>(null)
  const inputVideoRef = useRef<HTMLInputElement | null>(null)
  const textareaTextoRef = useRef<HTMLTextAreaElement | null>(null)
  const textareaLegendaFotoRef = useRef<HTMLTextAreaElement | null>(null)

  const onVideoSelecionado = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!videoReelAceito(file)) {
      alert('Escolha um vídeo MP4 ou MOV.')
      return
    }
    if (file.size > VIDEO_REEL_MAX_BYTES) {
      alert('O arquivo passa de 20 MB. Envie um vídeo mais leve.')
      return
    }
    try {
      const duracao = await lerDuracaoVideoSegundos(file)
      if (duracao > VIDEO_REEL_MAX_SEGUNDOS + 0.4) {
        alert('O vídeo passa de 1:30. Escolha um trecho mais curto.')
        return
      }
      setVideoArquivo(file)
      setVideoDuracao(duracao)
      setVideoPreview((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
        return URL.createObjectURL(file)
      })
      setPainelFormato(false)
      setPainelDescricao(false)
      setPainelMarcacao(false)
    } catch {
      alert('Não foi possível ler esse vídeo.')
    }
  }

  const onFotoSelecionada = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      alert('Para publicar no feed, escolha um ficheiro de imagem.')
      return
    }
    setFotoPreview((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    setFormatoFoto(null)
    setPainelFormato(true)
    setPainelDescricao(false)
    setPainelMarcacao(false)
    setPixelCrop(null)
  }

  const dispararSeletorFicheiro = useCallback((input: HTMLInputElement | null) => {
    if (!input) return
    ignorarIrParaTextoAteRef.current = performance.now() + 650
    try {
      const el = input as HTMLInputElement & { showPicker?: () => void | Promise<void> }
      if (typeof el.showPicker === 'function') {
        const maybe = el.showPicker()
        if (maybe != null && typeof (maybe as Promise<void>).then === 'function') {
          void (maybe as Promise<void>).catch(() => input.click())
        }
        return
      }
    } catch {
      /* Transient activation / browser sem suporte */
    }
    input.click()
  }, [])

  const onPixelCropChange = useCallback((c: PixelCrop | null) => {
    setPixelCrop(c)
  }, [])

  useEffect(() => {
    abaRef.current = aba
  }, [aba])

  /** Tremer o botão Formato uma vez por nova imagem (ignora se o utilizador pediu menos movimento). */
  useEffect(() => {
    if (!fotoPreview || typeof window === 'undefined') {
      setTremerBotaoFormato(false)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTremerBotaoFormato(false)
      return
    }
    setTremerBotaoFormato(true)
    const t = window.setTimeout(() => setTremerBotaoFormato(false), 480)
    return () => window.clearTimeout(t)
  }, [fotoPreview])

  useEffect(() => {
    if (!pathname.includes('/feed/criar')) setBarraInferiorOculta(false)
  }, [pathname])

  useEffect(() => {
    const onKb = (e: Event) => {
      const d = (e as CustomEvent<{ hide?: boolean }>).detail
      setBarraInferiorOculta(!!d?.hide)
    }
    window.addEventListener('guia-criar-keyboard', onKb as EventListener)
    return () => window.removeEventListener('guia-criar-keyboard', onKb as EventListener)
  }, [])

  /**
   * Esconder a BottomBar do app: teclado, foco no texto, ou painel de legenda na FOTO.
   * (Só `delta` no iOS oscila ao rolar o `textarea` e a barra reaparecia; foco + limiar 72px evita isso.)
   */
  useEffect(() => {
    const emit = (hide: boolean) => {
      window.dispatchEvent(new CustomEvent('guia-criar-keyboard', { detail: { hide } }))
    }

    const monitorar =
      aba === 'texto' ||
      (aba === 'foto' && painelDescricao && Boolean(fotoPreview)) ||
      (aba === 'video' && painelDescricao && Boolean(videoPreview))

    if (!monitorar) {
      emit(false)
      return
    }

    const soLegendaFoto =
      (aba === 'foto' && painelDescricao && Boolean(fotoPreview)) ||
      (aba === 'video' && painelDescricao && Boolean(videoPreview))

    const tecladoProvavelmenteVisivel = () => {
      const vv = window.visualViewport
      if (!vv) return false
      return window.innerHeight - vv.height > 72
    }

    const focoNesteModulo = () => {
      const a = document.activeElement
      return (
        a === textareaTextoRef.current ||
        (textareaLegendaFotoRef.current != null && a === textareaLegendaFotoRef.current)
      )
    }

    const check = () => {
      emit(soLegendaFoto || tecladoProvavelmenteVisivel() || focoNesteModulo())
    }

    check()
    const vv = window.visualViewport
    vv?.addEventListener('resize', check)
    vv?.addEventListener('scroll', check)
    window.addEventListener('resize', check)
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', check)

    return () => {
      vv?.removeEventListener('resize', check)
      vv?.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', check)
      emit(false)
    }
  }, [aba, painelDescricao, fotoPreview, videoPreview])

  const abrirSeletorFotoNativo = useCallback(() => {
    dispararSeletorFicheiro(inputFototecaRef.current)
  }, [dispararSeletorFicheiro])

  const abrirSeletorVideoNativo = useCallback(() => {
    dispararSeletorFicheiro(inputVideoRef.current)
  }, [dispararSeletorFicheiro])

  const videoPreviewRef = useRef<string | null>(null)
  useEffect(() => {
    videoPreviewRef.current = videoPreview
  }, [videoPreview])
  useEffect(() => {
    return () => {
      const url = videoPreviewRef.current
      if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  }, [])

  const atualizarLayoutTexto = useCallback(() => {
    if (abaRef.current !== 'texto') return
    const header = headerRef.current
    if (!header) return
    const vv = window.visualViewport
    const headerBottom = header.getBoundingClientRect().bottom
    const areaVisivelInferior = vv ? vv.offsetTop + vv.height : window.innerHeight
    const reservaBarra = barraInferiorOculta ? 0 : ALTURA_BARRA_INFERIOR_APP_PX
    const height = Math.max(96, Math.floor(areaVisivelInferior - headerBottom - reservaBarra))
    const top = Math.floor(headerBottom)

    setTextoLayout((prev) => {
      if (prev?.top === top && prev?.height === height) return prev
      return { top, height }
    })
  }, [barraInferiorOculta])

  const focarTextarea = useCallback(() => {
    const el = textareaTextoRef.current
    if (!el) return
    el.focus({ preventScroll: true })
    try {
      el.setSelectionRange(el.value.length, el.value.length)
    } catch {
      /* noop */
    }
  }, [])

  /** Medição + bloqueio de scroll da página (só o textarea rola). */
  useLayoutEffect(() => {
    if (aba !== 'texto') {
      setTextoLayout(null)
      return
    }

    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    const header = headerRef.current
    if (header) {
      const vv = window.visualViewport
      const headerBottom = header.getBoundingClientRect().bottom
      const areaVisivelInferior = vv ? vv.offsetTop + vv.height : window.innerHeight
      const reservaBarra = barraInferiorOculta ? 0 : ALTURA_BARRA_INFERIOR_APP_PX
      const height = Math.max(96, Math.floor(areaVisivelInferior - headerBottom - reservaBarra))
      const top = Math.floor(headerBottom)
      flushSync(() => setTextoLayout({ top, height }))
    }

    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => focarTextarea())
    })

    return () => {
      cancelAnimationFrame(id)
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
    }
  }, [aba, focarTextarea, barraInferiorOculta])

  useEffect(() => {
    if (aba !== 'texto') return

    atualizarLayoutTexto()
    const run = () =>
      requestAnimationFrame(() => {
        atualizarLayoutTexto()
        if (abaRef.current !== 'texto') return
        const ta = textareaTextoRef.current
        if (ta && document.activeElement !== ta) focarTextarea()
      })

    const vv = window.visualViewport
    vv?.addEventListener('resize', run)
    vv?.addEventListener('scroll', run)
    window.addEventListener('resize', run)
    let ro: ResizeObserver | null = null
    const attachHeaderObserver = () => {
      const el = headerRef.current
      if (!el || ro) return
      ro = new ResizeObserver(run)
      ro.observe(el)
    }
    attachHeaderObserver()
    const rafAttach = requestAnimationFrame(attachHeaderObserver)

    const focusTexto = () => focarTextarea()
    requestAnimationFrame(focusTexto)
    const focusDelaysMs = [0, 50, 120, 250, 450, 700]
    const timers = focusDelaysMs.map((ms) => window.setTimeout(focusTexto, ms))

    const onVis = () => {
      if (document.visibilityState !== 'visible') return
      focarTextarea()
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      document.removeEventListener('visibilitychange', onVis)
      cancelAnimationFrame(rafAttach)
      vv?.removeEventListener('resize', run)
      vv?.removeEventListener('scroll', run)
      window.removeEventListener('resize', run)
      ro?.disconnect()
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [aba, atualizarLayoutTexto, focarTextarea, barraInferiorOculta])

  /** Chrome: teclado sobrepõe o layout em vez de redimensionar a viewport (evita empurrar a barra inferior). */
  useEffect(() => {
    if (aba !== 'texto') return
    const nav = navigator as Navigator & { virtualKeyboard?: { overlaysContent?: boolean } }
    const vk = nav.virtualKeyboard
    if (!vk || typeof vk.overlaysContent !== 'boolean') return
    try {
      const prev = vk.overlaysContent
      vk.overlaysContent = true
      return () => {
        try {
          vk.overlaysContent = prev
        } catch {
          /* noop */
        }
      }
    } catch {
      /* noop */
    }
  }, [aba])

  const onTextoBlur = useCallback(
    (e: FocusEvent<HTMLTextAreaElement>) => {
      if (abaRef.current !== 'texto') return
      if (navegandoParaFotoRef.current) return
      const alvo = e.relatedTarget
      if (alvo instanceof Node) {
        if (headerRef.current?.contains(alvo)) return
        if (publicarTextoBarRef.current?.contains(alvo)) return
      }
      const refocar = () => {
        if (abaRef.current !== 'texto') return
        if (navegandoParaFotoRef.current) return
        const active = document.activeElement
        if (active && headerRef.current?.contains(active)) return
        if (active && publicarTextoBarRef.current?.contains(active)) return
        focarTextarea()
      }
      window.setTimeout(refocar, 0)
      requestAnimationFrame(() => requestAnimationFrame(refocar))
    },
    [focarTextarea]
  )

  const onTextoChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setTexto(e.target.value)
    const el = e.target
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
  }

  const handleSubmit = async (origem: 'foto' | 'texto' | 'video') => {
    if (loading) return
    if (!podeInteragirFeedSocial) {
      avisarBloqueioFeed()
      return
    }
    if (origem === 'foto') {
      if (!fotoPreview || formatoFoto == null || !pixelCrop) return
    } else if (origem === 'video') {
      if (!videoArquivo || videoDuracao == null || videoDuracao > VIDEO_REEL_MAX_SEGUNDOS + 0.4) return
    } else if (!texto.trim()) {
      return
    }

    setLoadingMsg('Preparando sua publicação…')
    setLoadingInicioMs(Date.now())
    setLoading(true)
    try {
      setLoadingMsg('Verificando login…')
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        alert('Faça login para continuar')
        return
      }

      let fotoUrl: string | null = null
      let conteudoVideoUrl: string | null = null
      let posterUrl: string | null = null
      let duracaoSegundos: number | null = null
      let fileToUpload: File | null = null

      if (origem === 'foto' && fotoPreview && formatoFoto != null && pixelCrop) {
        setLoadingMsg('Preparando imagem…')
        const meta = FORMATOS[formatoFoto]
        const blob = await getCroppedImageBlob(
          fotoPreview,
          pixelCrop,
          meta.w,
          meta.h,
          'image/jpeg',
          0.92
        )
        fileToUpload = new File([blob], `post-${Date.now()}.jpg`, { type: 'image/jpeg' })
      }

      if (fileToUpload) {
        setLoadingMsg('Enviando imagem…')

        if (agendarCardKey && origem === 'foto') {
          const url = await uploadMidiaAgendada(session.user.id, 'foto', fileToUpload)
          salvarDraftAgendamento(agendarCardKey, {
            kind: 'foto',
            conteudoUrl: url,
            texto: texto.trim(),
            previewUrl: url,
          })
          setLoadingMsg('Conteúdo salvo! Voltando ao agendamento…')
          router.push(urlRetornoAgendamento(agendarCardKey))
          return
        }

        const fileName = `${Date.now()}.jpg`
        const filePath = `${session.user.id}/${fileName}`

        const { error: uploadError } = await supabase.storage.from('posts').upload(filePath, fileToUpload, {
          upsert: false,
        })

        if (uploadError) throw uploadError

        const { data: pub } = supabase.storage.from('posts').getPublicUrl(filePath)
        fotoUrl = pub.publicUrl
      }

      if (origem === 'video' && videoArquivo) {
        setLoadingMsg('Preparando capa…')
        const capa = await capturarCapaVideo(videoArquivo)
        const ext = extensaoVideoReel(videoArquivo)
        const stamp = Date.now()
        const videoPath = `${session.user.id}/${stamp}.${ext}`
        const posterPath = `${session.user.id}/${stamp}-capa.jpg`
        setLoadingMsg('Enviando vídeo…')
        const { error: erroVideo } = await supabase.storage.from('posts').upload(videoPath, videoArquivo, {
          upsert: false,
          contentType: ext === 'mov' ? 'video/quicktime' : 'video/mp4',
        })
        if (erroVideo) throw erroVideo
        const { error: erroCapa } = await supabase.storage.from('posts').upload(
          posterPath,
          new File([capa], `${stamp}-capa.jpg`, { type: 'image/jpeg' }),
          { upsert: false, contentType: 'image/jpeg' },
        )
        if (erroCapa) throw erroCapa
        conteudoVideoUrl = supabase.storage.from('posts').getPublicUrl(videoPath).data.publicUrl
        posterUrl = supabase.storage.from('posts').getPublicUrl(posterPath).data.publicUrl
        fotoUrl = posterUrl
        duracaoSegundos = Math.min(
          VIDEO_REEL_MAX_SEGUNDOS,
          Math.max(1, Math.round(videoDuracao ?? 1)),
        )
      }

      const tipo =
        origem === 'video'
          ? 'video'
          : origem === 'texto'
            ? 'texto'
            : fotoUrl && texto.trim()
              ? 'misto'
              : fotoUrl
                ? 'foto'
                : 'texto'

      setLoadingMsg('Criando publicação…')
      const roleUsuario = userRole != null ? String(userRole) : 'turista'
      const publicarComoEmpresa =
        profissionalOperaComoEmpresaHospedagem(
          roleUsuario,
          ehAnfitriao,
          modoAnfitriao,
          empresaHospedagemId,
          empresaHospedagemLiberada,
        ) ||
        profissionalOperaComoEmpresaAgencia(
          roleUsuario,
          ehGuia,
          modoGuiaEfetivo,
          empresaAgenciaId,
          empresaAgenciaLiberada,
        ) ||
        profissionalOperaComoEmpresaAgenciaVan(
          roleUsuario,
          ehVan,
          modoVanEfetivo,
          empresaAgenciaVanId,
          empresaAgenciaVanLiberada,
        )
      const empresaIdPost = profissionalOperaComoEmpresaHospedagem(
        roleUsuario,
        ehAnfitriao,
        modoAnfitriao,
        empresaHospedagemId,
        empresaHospedagemLiberada,
      )
        ? empresaHospedagemId
        : profissionalOperaComoEmpresaAgencia(
              roleUsuario,
              ehGuia,
              modoGuiaEfetivo,
              empresaAgenciaId,
              empresaAgenciaLiberada,
            )
          ? empresaAgenciaId
          : profissionalOperaComoEmpresaAgenciaVan(
                roleUsuario,
                ehVan,
                modoVanEfetivo,
                empresaAgenciaVanId,
                empresaAgenciaVanLiberada,
              )
            ? empresaAgenciaVanId
            : null
      const { error } = await supabase.from('posts').insert({
        autor_id: session.user.id,
        autor_tipo: publicarComoEmpresa ? 'empresa' : roleUsuario,
        empresa_id: publicarComoEmpresa && empresaIdPost ? empresaIdPost : null,
        texto: !texto.trim() ? null : texto,
        foto_url: fotoUrl,
        conteudo_url: origem === 'video' ? conteudoVideoUrl : fotoUrl,
        tipo,
        ...(origem === 'video'
          ? { poster_url: posterUrl, duracao_segundos: duracaoSegundos }
          : {}),
        empresa_marcada_id:
          (origem === 'foto' || origem === 'video') && podeMarcarEmpresa && empresaMarcada?.empresaId
            ? empresaMarcada.empresaId
            : null,
      })

      if (error) {
        const msg = error.message ?? ''
        if (origem === 'video' && /poster_url|duracao_segundos/i.test(msg)) {
          alert('Falta aplicar no banco a migration dos vídeos (posts_video_reel).')
          return
        }
        throw error
      }

      setLoadingMsg('Publicado! Redirecionando…')
      const destinoEmpresa = await obterUrlPosPublicacaoEmpresa(supabase)
      router.push(destinoEmpresa ?? '/feed')
      router.refresh()
    } catch (err) {
      console.error('Erro ao criar publicação:', err)
      alert('Não foi possível publicar. Tente novamente.')
    } finally {
      setLoading(false)
      setLoadingInicioMs(null)
    }
  }

  const formatosRow = (
    <div className="mb-1.5 mt-4 flex w-full flex-nowrap gap-1.5 sm:gap-2">
      {(Object.keys(FORMATOS) as FormatoFoto[]).map((key) => {
        const f = FORMATOS[key]
        const ativo = formatoFoto === key
        return (
          <button
            key={key}
            type="button"
            onClick={() => {
              setFormatoFoto(key)
            }}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-lg border px-1 py-2 text-xs transition sm:px-2 ${
              ativo
                ? 'border-[#0097b2] bg-[#0097b2]/10 text-[#0097b2]'
                : 'border-gray-200 bg-white font-bold text-[#0097b2]/80'
            }`}
          >
            <span className="text-[11px] font-bold leading-tight sm:text-xs">{f.label}</span>
            <div
              className={`shrink-0 rounded-sm border-2 border-current bg-[#0097b2]/20 ${f.miniAspectClass}`}
              aria-hidden
            />
          </button>
        )
      })}
    </div>
  )

  /** Até medir o header: área visível grande (evita painel 1×1px — iOS não abre teclado). SSR-safe. */
  const estiloPainelTexto =
    aba === 'texto'
      ? textoLayout
        ? { top: textoLayout.top, height: textoLayout.height }
        : { top: '3.5rem', height: 'calc(100dvh - 3.5rem)' }
      : undefined

  /** Sem preview na FOTO: altura só pelo conteúdo — evita faixa vazia enorme entre o texto e a BottomBar (`min-h-[100dvh]` + pouco conteúdo). */
  const alturaMinRaiz =
    (aba === 'foto' && !fotoPreview) || (aba === 'video' && !videoPreview) ? 'min-h-0' : 'min-h-[100dvh]'

  return (
    <div
      className={`relative isolate flex ${alturaMinRaiz} flex-col overflow-hidden ${
        aba === 'foto' || aba === 'video'
          ? 'bg-[#f0f9ff]'
          : 'bg-gradient-to-br from-[#faf8f3] from-[12%] via-white via-[48%] to-stone-300'
      } ${aba === 'texto' ? 'pb-0' : ''}`}
      aria-busy={loading}
    >
      {loading ? (
        <LoadingOverlay mensagem={loadingMsg} iniciadoEm={loadingInicioMs} detalhe="Aguarde, não feche esta tela." />
      ) : null}
      {aba === 'foto' || aba === 'video' ? (
        <CriarFotoDreamBackdrop />
      ) : (
        <>
          <div
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_100%_58%_at_50%_-8%,rgba(255,255,255,0.82),transparent_56%)]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_0%_100%,rgba(214,211,209,0.38),transparent_44%)]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_100%_28%,rgba(245,240,232,0.5),transparent_40%)]"
            aria-hidden
          />
        </>
      )}
      <input
        ref={inputFototecaRef}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Escolher foto na fototeca"
        onChange={onFotoSelecionada}
      />
      <input
        ref={inputVideoRef}
        type="file"
        accept="video/mp4,video/quicktime,.mp4,.mov"
        className="sr-only"
        aria-label="Escolher vídeo"
        onChange={(e) => void onVideoSelecionado(e)}
      />

      <div
        ref={headerRef}
        className="sticky top-0 z-30 flex items-stretch justify-between gap-2 border-b border-gray-200 bg-white pt-safe shadow-sm"
        data-criar-header
      >
        <div className="flex min-w-0 flex-1">
          <button
            type="button"
            className={tabCls(aba === 'foto')}
            onPointerDownCapture={() => {
              navegandoParaFotoRef.current = true
            }}
            onClick={() => irParaFoto()}
          >
            FOTO
          </button>
          {!agendarCardKey ? (
            <button type="button" className={tabCls(aba === 'video')} onClick={() => irParaVideo()}>
              VÍDEO
            </button>
          ) : null}
          {!agendarCardKey ? (
            <button
              type="button"
              className={tabCls(aba === 'texto')}
              onClick={irParaTexto}
              onPointerDown={(e) => {
                if (aba === 'texto') e.preventDefault()
              }}
            >
              TEXTO
            </button>
          ) : null}
        </div>
      </div>

      {aba === 'foto' ? (
        <div
          className={`relative flex min-h-0 flex-col px-2 pt-0 sm:px-3 ${fotoPreview ? 'min-h-0 flex-1' : ''}`}
        >
          {!fotoPreview ? (
            <>
              <div className="relative flex min-h-0 flex-none flex-col overflow-y-auto px-0.5 pb-0 pt-1 text-center sm:px-1.5">
                <div className="flex w-full min-w-0 shrink-0 flex-col items-center">
                  <Camera
                    size={48}
                    strokeWidth={2}
                    className="mx-auto mb-2 shrink-0 text-gray-700"
                    aria-hidden
                  />

                  <h1 className="mx-auto mb-3 flex min-w-0 w-full max-w-full flex-col items-center gap-1.5 px-0 text-center sm:gap-2 sm:px-0.5">
                    <span className="block w-full max-w-[20rem] font-normal leading-snug tracking-tight text-gray-700 text-[clamp(0.95rem,2.9vw+0.48rem,1.18rem)] sm:max-w-none">
                      Compartilhe seu momento
                    </span>
                    <span className="block w-full max-w-[20rem] font-normal leading-snug tracking-tight text-gray-800 text-[clamp(1.2rem,4.8vw+0.55rem,1.72rem)] sm:max-w-none sm:text-[clamp(1.35rem,5.2vw+0.6rem,1.95rem)]">
                      na Tríplice Fronteira
                    </span>
                  </h1>

                  <div className="mx-auto mt-1 w-full max-w-[280px] shrink-0 pb-0 sm:max-w-xs">
                    <div className="grid grid-cols-2 gap-3">
                    {INSPIRACAO_TRIPLA.map((item, i) => (
                      <div
                        key={item.src}
                        className="relative aspect-square w-full overflow-hidden rounded-xl shadow-sm ring-1 ring-black/5"
                      >
                        <Image
                          src={item.src}
                          alt={item.alt}
                          fill
                          className="object-cover"
                          sizes="(max-width: 640px) 45vw, 200px"
                          priority={i === 0}
                        />
                      </div>
                    ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={abrirSeletorFotoNativo}
                    className="mx-auto mt-6 flex w-[min(100%,220px)] min-w-[200px] items-center justify-center gap-2 rounded-xl bg-[#00cf42] px-6 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#00b83a] active:bg-[#009e32]"
                  >
                    <Camera size={18} strokeWidth={2.25} className="shrink-0" aria-hidden />
                    Publicar Foto
                  </button>

                  <p className="mx-auto mt-5 max-w-md px-1 text-base font-normal text-gray-600 sm:mt-6">
                    Mostre o que você está vivendo agora
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="relative w-full shrink-0">
                <CriarPostRecorteMovel
                  key={`${fotoPreview}-${String(formatoFoto ?? '')}`}
                  imageSrc={fotoPreview}
                  aspect={formatoFoto != null ? FORMATOS[formatoFoto].aspect : 1}
                  ativo={formatoFoto != null}
                  onPixelCropChange={onPixelCropChange}
                />
              </div>

              <div className="mt-2 flex w-full items-start gap-1 sm:gap-2">
                <div className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setPainelFormato((p) => !p)
                      setPainelDescricao(false)
                      setPainelMarcacao(false)
                    }}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm transition hover:opacity-95 active:opacity-90 ${
                      formatoFoto != null || painelFormato ? 'bg-[#00D443]' : 'bg-[#0097b2]'
                    } ${tremerBotaoFormato ? 'animate-criar-formato-shake-once' : ''}`}
                    aria-label="Escolha um formato"
                    aria-expanded={painelFormato}
                  >
                    <Ratio size={18} className="shrink-0" aria-hidden />
                  </button>
                  <p className="mt-1 text-center text-[11px] font-normal leading-tight text-[#0097b2] sm:text-xs">
                    Escolha um <span className="font-bold">formato</span>
                  </p>
                </div>
                <div className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setPainelDescricao((p) => !p)
                      setPainelFormato(false)
                      setPainelMarcacao(false)
                    }}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm transition hover:opacity-95 active:opacity-90 ${
                      texto.trim() || painelDescricao ? 'bg-[#00D443]' : 'bg-[#0097b2]'
                    }`}
                    aria-label="Deseja adicionar uma legenda?"
                    aria-expanded={painelDescricao}
                  >
                    <FileText size={18} className="shrink-0" aria-hidden />
                  </button>
                  <p className="mt-1 text-center text-[11px] font-normal leading-tight text-[#0097b2] sm:text-xs">
                    Deseja adicionar uma <span className="font-bold">legenda</span>?
                  </p>
                </div>
                {podeMarcarEmpresa ? (
                  <div className="flex min-w-0 flex-1 flex-col items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setPainelMarcacao((p) => !p)
                        setPainelFormato(false)
                        setPainelDescricao(false)
                      }}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm transition hover:opacity-95 active:opacity-90 ${
                        empresaMarcada || painelMarcacao ? 'bg-[#00D443]' : 'bg-[#0097b2]'
                      }`}
                      aria-label="Deseja marcar uma empresa?"
                      aria-expanded={painelMarcacao}
                    >
                      <MapPin size={18} className="shrink-0" aria-hidden />
                    </button>
                    <p className="mt-1 text-center text-[11px] font-normal leading-tight text-[#0097b2] sm:text-xs">
                      Deseja <span className="font-bold">marcar</span> uma empresa?
                    </p>
                  </div>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setPainelFormato(false)
                      setPainelDescricao(false)
                      setPainelMarcacao(false)
                      dispararSeletorFicheiro(inputFototecaRef.current)
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0097b2] text-white shadow-sm transition hover:opacity-95 active:opacity-90"
                    aria-label="Mudar foto"
                  >
                    <Images size={18} className="shrink-0" aria-hidden />
                  </button>
                </div>
              </div>

              {painelFormato ? formatosRow : null}

              {painelDescricao ? (
                <textarea
                  ref={textareaLegendaFotoRef}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Legenda (opcional)..."
                  className="mt-2 w-full resize-none rounded-lg border border-gray-200 bg-white p-3 text-base font-bold whitespace-pre-wrap text-black placeholder:font-bold placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0097b2]"
                  rows={4}
                />
              ) : null}

              {painelMarcacao && podeMarcarEmpresa ? (
                <div className="mt-2 rounded-lg border border-gray-200 bg-white p-3">
                  {empresaMarcada ? (
                    <div className="mb-2 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5">
                      <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md bg-gray-100">
                        <AvatarImage src={empresaMarcada.fotoUrl} alt="" fill className="object-cover" sizes="32px" />
                      </div>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-800">
                        {empresaMarcada.nome}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEmpresaMarcada(null)}
                        className="rounded p-1 text-gray-500 hover:bg-gray-200"
                        aria-label="Remover empresa marcada"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    </div>
                  ) : null}
                  <label className="relative block">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={termoMarcacao}
                      onChange={(e) => setTermoMarcacao(e.target.value)}
                      placeholder="Buscar empresa..."
                      className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0097b2]"
                    />
                  </label>
                  {buscandoMarcacao ? (
                    <p className="mt-2 text-center text-xs text-gray-400">Buscando…</p>
                  ) : null}
                  {!buscandoMarcacao && termoMarcacao.trim().length >= 2 && resultadosMarcacao.length === 0 ? (
                    <p className="mt-2 text-center text-xs text-gray-400">Nenhuma empresa encontrada</p>
                  ) : null}
                  {resultadosMarcacao.length > 0 ? (
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                      {resultadosMarcacao.map((emp) => (
                        <li key={emp.empresaId}>
                          <button
                            type="button"
                            onClick={() => {
                              setEmpresaMarcada(emp)
                              setTermoMarcacao('')
                              setResultadosMarcacao([])
                              setPainelMarcacao(false)
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50"
                          >
                            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md bg-gray-100">
                              <AvatarImage src={emp.fotoUrl} alt="" fill className="object-cover" sizes="32px" />
                            </div>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-gray-800">{emp.nome}</span>
                              <span className="block truncate text-xs text-gray-500">@{emp.username}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void handleSubmit('foto')}
                disabled={!fotoPreview || formatoFoto == null || !pixelCrop || loading}
                className="mt-2 w-full rounded-xl bg-[#00cf42] py-3 text-center text-base font-bold text-white shadow-md transition hover:bg-[#00b83a] active:bg-[#009e32] disabled:opacity-50"
                style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
              >
                {loading ? 'Postando...' : 'Publicar'}
              </button>
            </>
          )}
        </div>
      ) : null}

      {aba === 'video' ? (
        <div className={`relative flex min-h-0 flex-col px-2 pt-0 sm:px-3 ${videoPreview ? 'min-h-0 flex-1' : ''}`}>
          {!videoPreview ? (
            <div className="relative flex min-h-0 flex-none flex-col items-center overflow-y-auto px-0.5 pb-6 pt-8 text-center">
              <Video size={48} strokeWidth={2} className="mb-3 text-gray-700" aria-hidden />
              <h1 className="text-xl font-normal tracking-tight text-gray-800">Publique um vídeo</h1>
              <p className="mt-2 max-w-xs text-sm text-gray-600">Até 1:30, na vertical, com no máximo 20 MB.</p>
              <button
                type="button"
                onClick={abrirSeletorVideoNativo}
                className="mx-auto mt-6 flex w-[min(100%,220px)] min-w-[200px] items-center justify-center gap-2 rounded-xl bg-[#00cf42] px-6 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#00b83a] active:bg-[#009e32]"
              >
                <Video size={18} strokeWidth={2.25} className="shrink-0" aria-hidden />
                Publicar vídeo
              </button>
            </div>
          ) : (
            <>
              <div className="mx-auto mt-3 w-full max-w-[280px] overflow-hidden rounded-xl bg-black">
                <video
                  src={videoPreview}
                  className="aspect-[9/16] w-full object-cover"
                  playsInline
                  muted
                  controls
                  preload="metadata"
                />
              </div>
              <p className="mt-2 text-center text-xs text-gray-600">
                {videoDuracao != null ? `${Math.min(90, Math.max(1, Math.round(videoDuracao)))}s · formato 9:16` : 'formato 9:16'}
              </p>

              <div className="mt-3 flex w-full items-start gap-1 sm:gap-2">
                <div className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setPainelDescricao((p) => !p)
                      setPainelMarcacao(false)
                    }}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm transition hover:opacity-95 active:opacity-90 ${
                      texto.trim() || painelDescricao ? 'bg-[#00D443]' : 'bg-[#0097b2]'
                    }`}
                    aria-label="Deseja adicionar uma legenda?"
                    aria-expanded={painelDescricao}
                  >
                    <FileText size={18} aria-hidden />
                  </button>
                  <p className="mt-1 text-center text-[11px] font-normal leading-tight text-[#0097b2] sm:text-xs">
                    Deseja adicionar uma <span className="font-bold">legenda</span>?
                  </p>
                </div>
                {podeMarcarEmpresa ? (
                  <div className="flex min-w-0 flex-1 flex-col items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setPainelMarcacao((p) => !p)
                        setPainelDescricao(false)
                      }}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm transition hover:opacity-95 active:opacity-90 ${
                        empresaMarcada || painelMarcacao ? 'bg-[#00D443]' : 'bg-[#0097b2]'
                      }`}
                      aria-label="Deseja marcar uma empresa?"
                      aria-expanded={painelMarcacao}
                    >
                      <MapPin size={18} aria-hidden />
                    </button>
                    <p className="mt-1 text-center text-[11px] font-normal leading-tight text-[#0097b2] sm:text-xs">
                      Deseja <span className="font-bold">marcar</span> uma empresa?
                    </p>
                  </div>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    onClick={abrirSeletorVideoNativo}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0097b2] text-white shadow-sm transition hover:opacity-95 active:opacity-90"
                    aria-label="Trocar vídeo"
                  >
                    <Images size={18} aria-hidden />
                  </button>
                </div>
              </div>

              {painelDescricao ? (
                <textarea
                  ref={textareaLegendaFotoRef}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Legenda (opcional)..."
                  className="mt-2 w-full resize-none rounded-lg border border-gray-200 bg-white p-3 text-base font-bold whitespace-pre-wrap text-black placeholder:font-bold placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0097b2]"
                  rows={4}
                />
              ) : null}

              {painelMarcacao && podeMarcarEmpresa ? (
                <div className="mt-2 rounded-lg border border-gray-200 bg-white p-3">
                  {empresaMarcada ? (
                    <div className="mb-2 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5">
                      <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md bg-gray-100">
                        <AvatarImage src={empresaMarcada.fotoUrl} alt="" fill className="object-cover" sizes="32px" />
                      </div>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-800">{empresaMarcada.nome}</span>
                      <button
                        type="button"
                        onClick={() => setEmpresaMarcada(null)}
                        className="rounded p-1 text-gray-500 hover:bg-gray-200"
                        aria-label="Remover empresa marcada"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    </div>
                  ) : null}
                  <label className="relative block">
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
                    <input
                      type="search"
                      value={termoMarcacao}
                      onChange={(e) => setTermoMarcacao(e.target.value)}
                      placeholder="Buscar empresa..."
                      className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0097b2]"
                    />
                  </label>
                  {buscandoMarcacao ? <p className="mt-2 text-center text-xs text-gray-400">Buscando…</p> : null}
                  {!buscandoMarcacao && termoMarcacao.trim().length >= 2 && resultadosMarcacao.length === 0 ? (
                    <p className="mt-2 text-center text-xs text-gray-400">Nenhuma empresa encontrada</p>
                  ) : null}
                  {resultadosMarcacao.length > 0 ? (
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                      {resultadosMarcacao.map((emp) => (
                        <li key={emp.empresaId}>
                          <button
                            type="button"
                            onClick={() => {
                              setEmpresaMarcada(emp)
                              setTermoMarcacao('')
                              setResultadosMarcacao([])
                              setPainelMarcacao(false)
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50"
                          >
                            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md bg-gray-100">
                              <AvatarImage src={emp.fotoUrl} alt="" fill className="object-cover" sizes="32px" />
                            </div>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-gray-800">{emp.nome}</span>
                              <span className="block truncate text-xs text-gray-500">@{emp.username}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void handleSubmit('video')}
                disabled={!videoArquivo || videoDuracao == null || loading}
                className="mt-2 w-full rounded-xl bg-[#00cf42] py-3 text-center text-base font-bold text-white shadow-md transition hover:bg-[#00b83a] active:bg-[#009e32] disabled:opacity-50"
                style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
              >
                {loading ? 'Postando...' : 'Publicar'}
              </button>
            </>
          )}
        </div>
      ) : null}

      {/* Sempre montado: o focus() no toque da aba TEXTO precisa do elemento no DOM (iOS/Android). */}
      <div
        className={
          aba === 'texto'
            ? 'fixed left-0 right-0 z-20 flex min-h-0 min-w-0 flex-col border-t border-gray-100 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.06)]'
            : 'pointer-events-none fixed left-0 top-0 z-[-1] m-0 h-px max-h-[1px] w-px max-w-[1px] overflow-hidden border-0 p-0 opacity-0'
        }
        style={estiloPainelTexto}
        aria-hidden={aba === 'foto'}
      >
        <textarea
          ref={textareaTextoRef}
          value={texto}
          onChange={onTextoChange}
          onBlur={onTextoBlur}
          readOnly={aba === 'foto'}
          tabIndex={aba === 'texto' ? 0 : -1}
          autoFocus={aba === 'texto'}
          placeholder="O que você está pensando?"
          name="criar-post-texto"
          autoComplete="off"
          autoCorrect="on"
          autoCapitalize="sentences"
          spellCheck={true}
          inputMode="text"
          enterKeyHint="enter"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          className={`pointer-events-auto min-h-0 w-full min-w-0 flex-1 resize-none bg-white px-3 py-2 text-base font-bold leading-relaxed text-black placeholder:font-bold placeholder:text-gray-400 focus:outline-none focus:ring-0 ${aba === 'texto' ? '' : 'min-h-0 p-0'}`}
          style={{
            overflowY: aba === 'texto' ? 'auto' : 'hidden',
            WebkitOverflowScrolling: 'touch',
            touchAction: 'manipulation',
            caretColor: '#000',
          }}
        />
        {aba === 'texto' ? (
          <div
            ref={publicarTextoBarRef}
            className="pointer-events-auto shrink-0 border-t border-gray-200 bg-white px-3 pt-2"
            style={{
              paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 8px))',
            }}
          >
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => void handleSubmit('texto')}
              disabled={!texto.trim() || loading}
              className="w-full rounded-xl bg-[#00cf42] py-3 text-center text-base font-bold text-white shadow-md transition hover:bg-[#00b83a] active:bg-[#009e32] disabled:opacity-50"
            >
              {loading ? 'Publicando…' : 'Publicar'}
            </button>
          </div>
        ) : null}
      </div>
      <PopupAvisoBloqueioConta
        aberto={avisoFeedAberto}
        onFechar={fecharAvisoBloqueioFeed}
        titulo={tituloBloqueioFeed}
        mensagem={mensagemBloqueioFeed}
      />
    </div>
  )
}

export default function CriarPublicacaoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-gradient-to-br from-[#faf8f3] from-[12%] via-white via-[48%] to-stone-300" />
      }
    >
      <CriarPublicacaoPageInner />
    </Suspense>
  )
}

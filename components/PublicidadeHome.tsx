'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { useTranslations } from 'next-intl'
import { rpcAnon } from '@/lib/rpcAnon'
import { supabase } from '@/lib/supabase'
import { useEcossistemaAtivo } from '@/context/EcossistemaAtivoContext'
import { buscarIdsEmpresaEcossistema } from '@/lib/ecossistemaFiltro'
import { buscarIdsEmpresaPresencaPublicaVigente } from '@/lib/empresaPresencaPublica'

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10)
}

type AnuncioSlide = {
  id: string
  imagem_url: string
  link_url: string | null
  empresa_id: string | null
  ecossistema_id: string | null
}

const SWIPE_MIN_PX = 48
/** Intervalo de revezamento automático entre criativos ativos. */
const AUTO_ROTACAO_MS = 5000
/** Depois de um toque ou arraste, o banner escolhido fica mais tempo antes de voltar ao ritmo automático. */
const MANUAL_ROTACAO_MS = 8000

function chaveLastHome(ecoId: string) {
  return `guia_home_ultimo_anuncio_id_v2_${ecoId}`
}

function chaveCacheHome(ecoId: string) {
  return `guia_home_anuncios_cache_v2_${ecoId}`
}

function slidesDesdeCache(raw: string | null): AnuncioSlide[] | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return null
    const out: AnuncioSlide[] = []
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue
      const o = row as Record<string, unknown>
      const id = o.id != null ? String(o.id) : ''
      if (!id) continue
      out.push({
        id,
        imagem_url: String(o.imagem_url ?? ''),
        link_url: o.link_url != null ? String(o.link_url) : null,
        empresa_id: o.empresa_id != null ? String(o.empresa_id) : null,
        ecossistema_id: o.ecossistema_id != null ? String(o.ecossistema_id) : null,
      })
    }
    return out.length > 0 ? out : null
  } catch {
    return null
  }
}

function gravarCacheHome(ecoId: string, slides: AnuncioSlide[]) {
  if (!ecoId) return
  try {
    const k = chaveCacheHome(ecoId)
    if (slides.length > 0) sessionStorage.setItem(k, JSON.stringify(slides))
    else sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

function isSupabasePublicStorageUrl(url: string): boolean {
  try {
    const u = new URL(url)
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (!base) return false
    const host = new URL(base).hostname
    return u.hostname === host && u.pathname.includes('/storage/v1/object/public/')
  } catch {
    return false
  }
}

function BlocoImagemBanner({
  anuncio,
  alt,
  classNameHeight,
  priorizarCarregamento,
}: {
  anuncio: AnuncioSlide
  alt: string
  classNameHeight: string
  priorizarCarregamento?: boolean
}) {
  const imagem = anuncio.imagem_url ?? ''
  const usarNextImage = imagem && isSupabasePublicStorageUrl(imagem)

  return (
    <div className={`relative h-full w-full overflow-hidden rounded-lg bg-gray-200 ${classNameHeight}`}>
      {imagem ? (
        usarNextImage ? (
          <Image
            key={anuncio.id}
            src={imagem}
            alt={alt}
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 896px"
            priority={Boolean(priorizarCarregamento)}
            fetchPriority={priorizarCarregamento ? 'high' : 'auto'}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- URLs arbitrárias fora do remotePatterns
          <img
            key={anuncio.id}
            src={imagem}
            alt={alt}
            className="h-full w-full object-cover"
            fetchPriority={priorizarCarregamento ? 'high' : 'auto'}
          />
        )
      ) : null}
    </div>
  )
}

function linkEhRotaInterna(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//')
}

/** Ids já contabilizados nesta sessão (evita rajada ao voltar do idle / remount). */
const impressoesRegistradas = new Set<string>()

function SlideEnvoltorio({ anuncio, children }: { anuncio: AnuncioSlide; children: ReactNode }) {
  const hrefResolvido = (() => {
    const raw = anuncio.link_url != null ? String(anuncio.link_url).trim() : ''
    if (raw) return raw
    const empId = anuncio.empresa_id != null ? String(anuncio.empresa_id).trim() : ''
    return empId ? `/empresa/${empId}` : ''
  })()

  const registrarClique = useCallback(() => {
    void rpcAnon('registrar_clique_anuncio_home', { p_anuncio_id: anuncio.id }).then((res) => {
      if (!res.ok) console.warn('[PublicidadeHome] clique:', res.error)
    })
  }, [anuncio.id])

  if (!hrefResolvido) {
    return (
      <button
        type="button"
        className="block h-full w-full overflow-hidden rounded-lg text-left"
        onClick={registrarClique}
      >
        {children}
      </button>
    )
  }
  if (linkEhRotaInterna(hrefResolvido)) {
    return (
      <Link
        href={hrefResolvido}
        className="block h-full w-full overflow-hidden rounded-lg"
        onClick={registrarClique}
      >
        {children}
      </Link>
    )
  }
  return (
    <a
      href={hrefResolvido}
      target="_blank"
      rel="noopener noreferrer"
      className="block h-full w-full overflow-hidden rounded-lg"
      onClick={registrarClique}
    >
      {children}
    </a>
  )
}

/** Banner institucional (ADM) antes dos anúncios de empresa. A ordem interna de cada grupo permanece. */
function ordenarAdmPrimeiro(slides: AnuncioSlide[]): AnuncioSlide[] {
  const adm = slides.filter((s) => !s.empresa_id)
  const resto = slides.filter((s) => s.empresa_id)
  if (adm.length === 0) return slides
  return [...adm, ...resto]
}

/** Próximo índice após o último visto neste eco (round-robin). Sem last → aleatório se houver vários. */
function indiceInicialRotacao(slides: AnuncioSlide[], ecoId: string): number {
  if (slides.length === 0) return 0
  if (slides.length === 1) return 0
  if (slides.some((s) => !s.empresa_id)) return 0
  try {
    const lastId = ecoId ? sessionStorage.getItem(chaveLastHome(ecoId)) : null
    if (!lastId) {
      return Math.floor(Math.random() * slides.length)
    }
    const i = slides.findIndex((s) => s.id === lastId)
    if (i < 0) return Math.floor(Math.random() * slides.length)
    return (i + 1) % slides.length
  } catch {
    return 0
  }
}

export default function PublicidadeHome() {
  const t = useTranslations('Home')
  const { ativo, carregou: ecoCarregou, podeEscolher } = useEcossistemaAtivo()
  const ecoId = ativo?.id != null ? String(ativo.id).trim() : ''
  const compacto = podeEscolher
  const ecoIdRef = useRef(ecoId)
  ecoIdRef.current = ecoId
  const [anuncios, setAnuncios] = useState<AnuncioSlide[]>([])
  const [carregando, setCarregando] = useState(true)
  const [indice, setIndice] = useState(0)
  /** Android: banner maior para igualar o visual do iOS (mesmo CSS px renderiza menor no Chrome). */
  const [androidBanner, setAndroidBanner] = useState(false)
  const [viewportW, setViewportW] = useState(0)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const touchStartX = useRef<number | null>(null)
  /** Evita reaplicar rotação no fetch (bug: avançava 2× e “grudava” no mesmo criativo). */
  const rotacaoAplicadaRef = useRef(false)
  const indiceRef = useRef(0)
  const anunciosRef = useRef<AnuncioSlide[]>([])
  /** Próxima espera do carrossel. Troca manual grava 8s; o avanço automático volta para 5s. */
  const esperaRotacaoRef = useRef(AUTO_ROTACAO_MS)
  const [cicloRotacao, setCicloRotacao] = useState(0)

  indiceRef.current = indice
  anunciosRef.current = anuncios

  useLayoutEffect(() => {
    try {
      setAndroidBanner(/Android/i.test(navigator.userAgent || ''))
    } catch {
      setAndroidBanner(false)
    }
  }, [])

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const medir = () => setViewportW(el.clientWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', medir)
      return () => window.removeEventListener('resize', medir)
    }
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [carregando, anuncios.length])

  const aplicarSlides = useCallback((slides: AnuncioSlide[]) => {
    if (!rotacaoAplicadaRef.current) {
      const idx = indiceInicialRotacao(slides, ecoIdRef.current)
      rotacaoAplicadaRef.current = true
      setAnuncios(slides)
      setIndice(slides.length ? idx : 0)
    } else {
      setAnuncios(slides)
      setIndice((prev) => {
        if (slides.length === 0) return 0
        const idAtual = anunciosRef.current[prev]?.id
        if (idAtual) {
          const j = slides.findIndex((s) => s.id === idAtual)
          if (j >= 0) return j
        }
        return Math.min(prev, slides.length - 1)
      })
    }
  }, [])

  useLayoutEffect(() => {
    rotacaoAplicadaRef.current = false
    if (!ecoId) return
    try {
      const cached = slidesDesdeCache(sessionStorage.getItem(chaveCacheHome(ecoId)))
      if (cached && cached.length > 0) {
        aplicarSlides(ordenarAdmPrimeiro(cached))
        setCarregando(false)
      } else {
        setAnuncios([])
        setIndice(0)
      }
    } catch {
      /* ignore */
    }
  }, [aplicarSlides, ecoId])

  useEffect(() => {
    let vivo = true
    const ac = new AbortController()
    const abortTimer = window.setTimeout(() => ac.abort(), 6_000)
    const carregar = async () => {
      if (!ecoCarregou || !ecoId) {
        if (!ecoId) setAnuncios([])
        setCarregando(false)
        return
      }
      const hoje = isoDate(new Date())
      const queryHome = (cols: string) =>
        supabase
          .from('anuncios')
          .select(cols)
          .eq('tipo', 'home')
          .eq('status', 'ativo')
          .lte('periodo_inicio', hoje)
          .gte('periodo_fim', hoje)
          .order('created_at', { ascending: true })
          .abortSignal(ac.signal)

      let anRes0: Awaited<ReturnType<typeof queryHome>>
      let vigentes: Awaited<ReturnType<typeof buscarIdsEmpresaPresencaPublicaVigente>>
      let idsEco: Awaited<ReturnType<typeof buscarIdsEmpresaEcossistema>>
      try {
        ;[anRes0, vigentes, idsEco] = await Promise.all([
          queryHome('id, empresa_id, imagem_url, link_url, ecossistema_id'),
          buscarIdsEmpresaPresencaPublicaVigente(supabase),
          buscarIdsEmpresaEcossistema(supabase, ecoId, ac.signal),
        ])
      } catch (err) {
        if (!vivo) return
        console.warn('[PublicidadeHome] consulta interrompida:', err)
        setCarregando(false)
        return
      }

      let anRes = anRes0
      if (anRes.error && /ecossistema_id|schema cache|column/i.test(anRes.error.message)) {
        anRes = await queryHome('id, empresa_id, imagem_url, link_url')
      }

      if (!vivo) return
      if (anRes.error) {
        console.error(anRes.error)
        setAnuncios((prev) => (prev.length > 0 ? prev : []))
      } else {
        const noEco = idsEco ?? new Set<string>()
        const rows = (anRes.data ?? []) as unknown as Record<string, unknown>[]
        const slides: AnuncioSlide[] = rows
          .map((row) => ({
            id: String(row.id ?? ''),
            imagem_url: String(row.imagem_url ?? ''),
            link_url: row.link_url != null ? String(row.link_url) : null,
            empresa_id: row.empresa_id != null ? String(row.empresa_id) : null,
            ecossistema_id: row.ecossistema_id != null ? String(row.ecossistema_id) : null,
          }))
          .filter((s) => s.id)
          .filter((s) => {
            const emp = s.empresa_id
            if (emp) return noEco.has(emp) && vigentes.has(emp)
            return Boolean(s.ecossistema_id) && s.ecossistema_id === ecoId
          })
        const ordenados = ordenarAdmPrimeiro(slides)
        gravarCacheHome(ecoId, ordenados)
        aplicarSlides(ordenados)
      }
      setCarregando(false)
    }
    void carregar()
    return () => {
      vivo = false
      window.clearTimeout(abortTimer)
      ac.abort()
    }
  }, [aplicarSlides, ecoCarregou, ecoId])

  /** Grava o último visto deste eco só ao sair da home (não a cada troca de índice). */
  useEffect(() => {
    const idEco = ecoId
    return () => {
      const id = anunciosRef.current[indiceRef.current]?.id
      if (!id || !idEco) return
      try {
        sessionStorage.setItem(chaveLastHome(idEco), id)
      } catch {
        /* ignore */
      }
    }
  }, [ecoId])

  const n = anuncios.length

  useEffect(() => {
    if (n === 0) {
      setIndice(0)
      return
    }
    setIndice((prev) => (prev >= n ? n - 1 : prev))
  }, [n])

  /** Revezamento automático. Uma troca manual reinicia a espera em 8s; as seguintes voltam a 5s. */
  useEffect(() => {
    if (n <= 1) return
    const ms = esperaRotacaoRef.current
    const id = window.setTimeout(() => {
      esperaRotacaoRef.current = AUTO_ROTACAO_MS
      setIndice((i) => (i + 1) % n)
      setCicloRotacao((c) => c + 1)
    }, ms)
    return () => window.clearTimeout(id)
  }, [n, cicloRotacao])

  const irParaBanner = useCallback((proximo: number) => {
    if (n <= 1) return
    const idx = ((proximo % n) + n) % n
    if (idx === indiceRef.current) return
    esperaRotacaoRef.current = MANUAL_ROTACAO_MS
    setIndice(idx)
    setCicloRotacao((c) => c + 1)
  }, [n])

  useEffect(() => {
    if (!n) return
    const id = anuncios[indice]?.id
    if (!id) return
    if (impressoesRegistradas.has(id)) return
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return

    const t = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (impressoesRegistradas.has(id)) return
      impressoesRegistradas.add(id)
      void rpcAnon('registrar_impressao_anuncio_home', { p_anuncio_id: id }).then((res) => {
        if (!res.ok) {
          // 5xx/timeout: não retentar nesta sessão (evita fila de UPDATE na mesma linha).
          if (res.status > 0 && res.status < 500) {
            impressoesRegistradas.delete(id)
          }
          console.warn('[PublicidadeHome] impressão:', res.error)
        }
      })
    }, 1000)
    return () => window.clearTimeout(t)
  }, [anuncios, indice, n])

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0]?.clientX ?? null
  }, [])

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = touchStartX.current
      touchStartX.current = null
      if (start == null || n <= 1) return
      const end = e.changedTouches[0]?.clientX
      if (end == null) return
      const dx = end - start
      if (dx < -SWIPE_MIN_PX) irParaBanner(indiceRef.current + 1)
      else if (dx > SWIPE_MIN_PX) irParaBanner(indiceRef.current - 1)
    },
    [n, irParaBanner],
  )

  if (carregando) {
    return (
      <div className="shrink-0 px-4 py-2 text-center text-sm text-gray-400">
        {t('loading')}
      </div>
    )
  }

  const alt = t('adImageAlt')
  // iOS: 176/208 (referência). Android: ~+30% para compensar escala visual do Chrome.
  const blocoH = androidBanner
    ? 'min-h-[232px] h-[232px] sm:h-[272px]'
    : 'min-h-[176px] h-[176px] sm:h-[208px]'
  const slideW = viewportW > 0 ? viewportW : undefined

  return (
    <div
      className={
        compacto ? 'shrink-0 px-3 pb-2 pt-0 sm:-mt-1 sm:px-4 -mt-1' : 'shrink-0 px-3 pb-2 sm:px-4'
      }
    >
      <div className="w-full">
        {n > 0 ? (
          <div className="w-full">
            <div
              ref={viewportRef}
              className="relative w-full overflow-hidden rounded-lg"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              <div
                className="flex transition-transform duration-300 ease-out will-change-transform"
                style={{
                  transform:
                    slideW != null
                      ? `translate3d(-${indice * slideW}px,0,0)`
                      : `translate3d(-${indice * 100}%,0,0)`,
                }}
              >
                {anuncios.map((anuncio, slideIdx) => (
                  <div
                    key={anuncio.id}
                    className="shrink-0 grow-0"
                    style={
                      slideW != null
                        ? { width: slideW, minWidth: slideW, maxWidth: slideW }
                        : { width: '100%', minWidth: '100%', flexBasis: '100%' }
                    }
                  >
                    <SlideEnvoltorio anuncio={anuncio}>
                      <BlocoImagemBanner
                        anuncio={anuncio}
                        alt={alt}
                        classNameHeight={blocoH}
                        priorizarCarregamento={slideIdx === indice}
                      />
                    </SlideEnvoltorio>
                  </div>
                ))}
              </div>
            </div>
            {n > 1 ? (
              <div className="mt-2 flex justify-center gap-1.5" role="tablist" aria-label={t('carouselDotsLabel')}>
                {anuncios.map((a, idx) => (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === indice}
                    aria-label={t('carouselDot', { n: idx + 1 })}
                    onClick={() => irParaBanner(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === indice ? 'w-3 bg-[#0097b2]' : 'w-1.5 bg-gray-300'
                    }`}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div
            className={`flex ${blocoH} w-full flex-col items-center justify-center rounded-lg bg-gray-100 px-4 text-center`}
          >
            {compacto ? null : (
              <>
                <p className="font-medium text-gray-400">{t('adSpace')}</p>
                <p className="mt-0.5 text-xs text-gray-400 sm:text-sm">{t('adHere')}</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

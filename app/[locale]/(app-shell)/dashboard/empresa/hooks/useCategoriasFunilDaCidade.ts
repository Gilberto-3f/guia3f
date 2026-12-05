'use client'

import { useEffect, useState } from 'react'
import { resolverEcoCanaisPorCidade } from '@/lib/ecoCanaisPorCidade'
import type { EcossistemaBloco } from '@/lib/ecossistemas'
import {
  categoriasFunilDoBloco,
  type CategoriaProfissionalFunil,
} from '../components/funil-conversao/categoriasProfissionalFunil'

const CACHE_KEY = 'guia_ecos_catalogo_v1'

function lerCacheLocal(): EcossistemaBloco[] {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as EcossistemaBloco[]) : []
  } catch {
    return []
  }
}

async function carregarEcossistemas(): Promise<EcossistemaBloco[]> {
  const res = await fetch('/api/ecossistemas', { cache: 'no-store' })
  const json = (await res.json()) as { ecossistemas?: EcossistemaBloco[] }
  return Array.isArray(json.ecossistemas) ? json.ecossistemas : []
}

/** `null` enquanto a cidade ou o catálogo ainda não chegou. */
export function useCategoriasFunilDaCidade(cidade: string | null | undefined) {
  const [categorias, setCategorias] = useState<CategoriaProfissionalFunil[] | null>(null)

  useEffect(() => {
    if (cidade == null) {
      setCategorias(null)
      return
    }

    let cancel = false
    const aplicar = (blocos: EcossistemaBloco[]) => {
      if (cancel || blocos.length === 0) return
      const bloco = resolverEcoCanaisPorCidade(cidade, blocos)
      setCategorias(categoriasFunilDoBloco(bloco))
    }

    const cache = lerCacheLocal()
    if (cache.length > 0) aplicar(cache)

    void carregarEcossistemas()
      .then((blocos) => aplicar(blocos))
      .catch(() => {
        if (!cancel && cache.length === 0) setCategorias(categoriasFunilDoBloco(null))
      })

    return () => {
      cancel = true
    }
  }, [cidade])

  return categorias
}

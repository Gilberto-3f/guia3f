import { Bus, Car, Compass, Hotel, Smartphone, type LucideIcon } from 'lucide-react'
import { slugComunidadeOferecidoNoBloco } from '@/lib/ecossistemas'

export const CATEGORIAS_ORDEM = ['apps', 'vans', 'guias', 'taxistas', 'anfitrioes'] as const

export type CategoriaProfissionalFunil = (typeof CATEGORIAS_ORDEM)[number]

export const CATEGORIAS_CONFIG: Record<CategoriaProfissionalFunil, { label: string; Icon: LucideIcon }> = {
  apps: { label: 'Motoristas de App', Icon: Smartphone },
  vans: { label: 'Motoristas de Van', Icon: Bus },
  guias: { label: 'Guias de Turismo', Icon: Compass },
  taxistas: { label: 'Taxistas', Icon: Car },
  anfitrioes: { label: 'Anfitriões', Icon: Hotel },
}

const SLUG_POR_CATEGORIA_FUNIL: Record<CategoriaProfissionalFunil, string> = {
  apps: 'motorista_app',
  vans: 'van',
  guias: 'guia',
  taxistas: 'taxista',
  anfitrioes: 'anfitriao',
}

/** Categorias do funil que o ecossistema oferece (mesma regra dos canais). Sem bloco, as cinco. */
export function categoriasFunilDoBloco(
  bloco: { categorias_mobilidade?: unknown } | null | undefined,
): CategoriaProfissionalFunil[] {
  if (bloco == null) return [...CATEGORIAS_ORDEM]
  return CATEGORIAS_ORDEM.filter((cat) => slugComunidadeOferecidoNoBloco(SLUG_POR_CATEGORIA_FUNIL[cat], bloco))
}

export function slugDaCategoriaFunil(cat: CategoriaProfissionalFunil): string {
  return SLUG_POR_CATEGORIA_FUNIL[cat]
}

export function normalizarCategoriaProfissionalSlug(raw: string): CategoriaProfissionalFunil | null {
  const n = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  if ((CATEGORIAS_ORDEM as readonly string[]).includes(n)) return n as CategoriaProfissionalFunil
  if (n.includes('guia') || n === 'guia') return 'guias'
  if (n.includes('taxi') || n === 'taxista') return 'taxistas'
  if (n.includes('van') || n === 'motorista_van') return 'vans'
  if (n.includes('app') || n === 'motorista_app' || n === 'motoristas_app') return 'apps'
  if (n.includes('anfitri') || n === 'anfitriao') return 'anfitrioes'
  return null
}

export function agruparPorCategoria<T extends { categoria: string; total: number }>(
  items: T[],
): Record<CategoriaProfissionalFunil, T[]> {
  const porCategoria = Object.fromEntries(CATEGORIAS_ORDEM.map((cat) => [cat, [] as T[]])) as Record<
    CategoriaProfissionalFunil,
    T[]
  >

  for (const item of items) {
    const key = normalizarCategoriaProfissionalSlug(item.categoria)
    if (key) {
      porCategoria[key].push(item)
    }
  }

  for (const cat of CATEGORIAS_ORDEM) {
    porCategoria[cat].sort((a, b) => b.total - a.total)
  }

  return porCategoria
}

/** Ordena comunidades por total (ranking); empate mantém ordem padrão. */
export function ordenarCategoriasRanking(
  totais: Partial<Record<CategoriaProfissionalFunil, number>>,
  permitidas?: readonly CategoriaProfissionalFunil[],
): { categoria: CategoriaProfissionalFunil; total: number }[] {
  const ordem = permitidas ?? CATEGORIAS_ORDEM
  return ordem
    .map((categoria) => ({
      categoria,
      total: totais[categoria] ?? 0,
    }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total
      return ordem.indexOf(a.categoria) - ordem.indexOf(b.categoria)
    })
}

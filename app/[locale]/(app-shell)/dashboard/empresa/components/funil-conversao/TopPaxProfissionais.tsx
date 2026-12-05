'use client'

import type { PaxProfissional } from '../../types/dashboard.types'
import type { CategoriaProfissionalFunil } from './categoriasProfissionalFunil'
import LinhaProfissionalPax from './LinhaProfissionalPax'
import RelatorioPastasCategoria from './RelatorioPastasCategoria'

interface Props {
  paxPorProfissional: PaxProfissional[]
  referenciaVistoEm?: string | null
  pastasVistas?: Set<string>
  profissionaisVistos?: Set<string>
  onPastaVista?: (categoria: string) => void
  onProfissionalVisto?: (profissionalId: string) => void
  categoriasPermitidas?: readonly CategoriaProfissionalFunil[] | null
}

export default function TopPaxProfissionais({
  paxPorProfissional,
  referenciaVistoEm,
  pastasVistas,
  profissionaisVistos,
  onPastaVista,
  onProfissionalVisto,
  categoriasPermitidas,
}: Props) {
  return (
    <RelatorioPastasCategoria
      categoriasPermitidas={categoriasPermitidas}
      prefixoId="pax"
      items={paxPorProfissional}
      referenciaVistoEm={referenciaVistoEm}
      pastasVistas={pastasVistas}
      profissionaisVistos={profissionaisVistos}
      onPastaVista={onPastaVista}
      onProfissionalVisto={onProfissionalVisto}
      modoContagem="pax"
      rotuloBloco="PAX"
      vazioCategoria="Nenhum PAX nesta categoria"
      renderLinha={(prof, naoLidas, onVisto, posicao) => (
        <LinhaProfissionalPax
          key={prof.profissional_id}
          profissional={prof}
          naoLidas={naoLidas}
          onAberto={onVisto}
          posicao={posicao}
        />
      )}
    />
  )
}

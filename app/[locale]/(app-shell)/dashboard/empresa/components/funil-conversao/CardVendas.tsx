'use client'

import type { VendaProfissional } from '../../types/dashboard.types'
import type { CategoriaProfissionalFunil } from './categoriasProfissionalFunil'
import LinhaProfissionalVenda from './LinhaProfissionalVenda'
import RelatorioPastasCategoria from './RelatorioPastasCategoria'

interface Props {
  vendasPorProfissional: VendaProfissional[]
  vendasSemProfissional: number
  referenciaVistoEm?: string | null
  pastasVistas?: Set<string>
  profissionaisVistos?: Set<string>
  onPastaVista?: (categoria: string) => void
  onProfissionalVisto?: (profissionalId: string) => void
  categoriasPermitidas?: readonly CategoriaProfissionalFunil[] | null
}

export default function CardVendas({
  vendasPorProfissional,
  vendasSemProfissional,
  referenciaVistoEm,
  pastasVistas,
  profissionaisVistos,
  onPastaVista,
  onProfissionalVisto,
  categoriasPermitidas,
}: Props) {
  return (
    <div className="space-y-3">
      <RelatorioPastasCategoria
        categoriasPermitidas={categoriasPermitidas}
        prefixoId="venda"
        items={vendasPorProfissional}
        referenciaVistoEm={referenciaVistoEm}
        pastasVistas={pastasVistas}
        profissionaisVistos={profissionaisVistos}
        onPastaVista={onPastaVista}
        onProfissionalVisto={onProfissionalVisto}
        rotuloBloco="vendas"
        vazioCategoria="Nenhuma venda nesta categoria"
        renderLinha={(prof, naoLidas, onVisto, posicao) => (
          <LinhaProfissionalVenda
            key={prof.profissional_id}
            profissional={prof}
            naoLidas={naoLidas}
            onAberto={onVisto}
            posicao={posicao}
          />
        )}
      />
      {vendasSemProfissional > 0 ? (
        <p className="text-center text-sm text-gray-500">
          {vendasSemProfissional === 1
            ? '1 venda sem profissional vinculado'
            : `${vendasSemProfissional} vendas sem profissional vinculado`}
        </p>
      ) : null}
    </div>
  )
}

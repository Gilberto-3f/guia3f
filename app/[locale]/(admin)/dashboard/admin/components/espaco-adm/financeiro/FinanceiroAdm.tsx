'use client'

import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { CreditCard, Percent, Users } from 'lucide-react'
import { AdminSecaoChevron } from '../../shared/AdminSecaoChevron'
import { ConfigPlanos } from './ConfigPlanos'
import { ConfigComissoes } from './ConfigComissoes'
import { GestaoAssinaturas } from './GestaoAssinaturas'
import { useSolicitacoesPlanoNaoLidas } from '../../../hooks/useSolicitacoesPlanoNaoLidas'

const COR_LOGO = '#0097b2'

type SecaoId = 'planos' | 'assinaturas' | 'comissoes'

type SecaoMeta = {
  titulo: string
  Icon: LucideIcon
  descricao: string
}

const SECOES: Record<SecaoId, SecaoMeta> = {
  planos: {
    titulo: 'Configuração de Planos',
    Icon: CreditCard,
    descricao: '',
  },
  assinaturas: {
    titulo: 'Gestão de Assinaturas',
    Icon: Users,
    descricao: '',
  },
  comissoes: {
    titulo: 'Gestão de Comissões',
    Icon: Percent,
    descricao: '',
  },
}

const ORDEM_SECOES: SecaoId[] = ['planos', 'assinaturas', 'comissoes']

export function FinanceiroAdm() {
  const solicitacoesPlano = useSolicitacoesPlanoNaoLidas()
  const [secoes, setSecoes] = useState<Record<SecaoId, boolean>>(() =>
    Object.fromEntries(ORDEM_SECOES.map((id) => [id, false])) as Record<SecaoId, boolean>,
  )

  const toggle = (id: SecaoId) => {
    setSecoes((p) => ({ ...p, [id]: !p[id] }))
  }

  function renderConteudo(id: SecaoId) {
    switch (id) {
      case 'planos':
        return <ConfigPlanos />
      case 'assinaturas':
        return <GestaoAssinaturas />
      case 'comissoes':
        return <ConfigComissoes />
      default:
        return null
    }
  }

  return (
    <div className="space-y-2">
      {ORDEM_SECOES.map((id) => {
        const meta = SECOES[id]
        return (
          <AdminSecaoChevron
            key={id}
            titulo={meta.titulo}
            tituloGrande
            icone={meta.Icon}
            corTitulo={COR_LOGO}
            badge={id === 'assinaturas' ? solicitacoesPlano.naoLidas : undefined}
            badgeVermelho
            aberta={secoes[id]}
            onToggle={() => toggle(id)}
            descricao={meta.descricao}
          >
            {renderConteudo(id)}
          </AdminSecaoChevron>
        )
      })}
    </div>
  )
}

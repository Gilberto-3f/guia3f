/**
 * Um reel por vez no feed. Quem está mais visível toca; os outros pausam.
 * @type {Map<string, { ratio: number, play: () => void, pause: () => void }>}
 */
const entradas = new Map()
/** @type {string | null} */
let ativo = null
let ouvindoAba = false

const MINIMO_PARA_TOCAR = 0.6

function eleger() {
  if (typeof document !== 'undefined' && document.hidden) {
    for (const item of entradas.values()) item.pause()
    ativo = null
    return
  }
  let melhor = /** @type {string | null} */ (null)
  let ratio = MINIMO_PARA_TOCAR - 0.001
  for (const [id, item] of entradas) {
    if (item.ratio > ratio) {
      melhor = id
      ratio = item.ratio
    }
  }
  if (melhor === ativo) {
    if (melhor) entradas.get(melhor)?.play()
    return
  }
  if (ativo) entradas.get(ativo)?.pause()
  ativo = melhor
  if (melhor) entradas.get(melhor)?.play()
}

function garantirOuvinteAba() {
  if (ouvindoAba || typeof document === 'undefined') return
  ouvindoAba = true
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const item of entradas.values()) item.pause()
      ativo = null
      return
    }
    eleger()
  })
}

/**
 * @param {string} id
 * @param {{ play: () => void, pause: () => void }} api
 */
export function registrarReel(id, api) {
  garantirOuvinteAba()
  entradas.set(id, { ratio: 0, play: api.play, pause: api.pause })
  return () => {
    const atual = entradas.get(id)
    atual?.pause()
    entradas.delete(id)
    if (ativo === id) {
      ativo = null
      eleger()
    }
  }
}

/** @param {string} id @param {number} ratio */
export function atualizarVisibilidadeReel(id, ratio) {
  const item = entradas.get(id)
  if (!item) return
  item.ratio = ratio
  eleger()
}

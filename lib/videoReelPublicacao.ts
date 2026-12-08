/** Limites do reel no PWA: o arquivo original já precisa caber, sem conversão no servidor. */

export const VIDEO_REEL_MAX_BYTES = 20 * 1024 * 1024
export const VIDEO_REEL_MAX_SEGUNDOS = 90

export function videoReelAceito(file: File): boolean {
  const tipo = file.type.toLowerCase()
  if (tipo === 'video/mp4' || tipo === 'video/quicktime') return true
  const nome = file.name.toLowerCase()
  return nome.endsWith('.mp4') || nome.endsWith('.mov')
}

export function extensaoVideoReel(file: File): 'mp4' | 'mov' {
  if (file.type.toLowerCase() === 'video/quicktime' || file.name.toLowerCase().endsWith('.mov')) return 'mov'
  return 'mp4'
}

function abrirVideoLocal(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.setAttribute('playsinline', '')
    video.onerror = () => reject(new Error('video'))
    video.onloadedmetadata = () => resolve(video)
    video.src = url
  })
}

function soltarVideo(video: HTMLVideoElement) {
  video.pause()
  video.removeAttribute('src')
  video.load()
}

export async function lerDuracaoVideoSegundos(file: File): Promise<number> {
  const url = URL.createObjectURL(file)
  try {
    const video = await abrirVideoLocal(url)
    const duracao = video.duration
    soltarVideo(video)
    if (!Number.isFinite(duracao) || duracao <= 0) throw new Error('duração')
    return duracao
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Um quadro JPEG depois do início. O primeiro frame costuma vir preto. */
export async function capturarCapaVideo(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const video = await abrirVideoLocal(url)
    try {
      await video.play()
    } catch {
      /* Sem gesto do usuário o quadro em currentTime ainda pode ser desenhado. */
    }
    video.pause()
    const duracao = Number.isFinite(video.duration) ? video.duration : 1
    const alvo = Math.min(0.2, Math.max(0, duracao * 0.05))
    if (alvo > 0) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 800)
        video.addEventListener(
          'seeked',
          () => {
            window.clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
        try {
          video.currentTime = alvo
        } catch {
          window.clearTimeout(timer)
          resolve()
        }
      })
    }
    const largura = video.videoWidth || 720
    const altura = video.videoHeight || 1280
    const escala = largura > 720 ? 720 / largura : 1
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(largura * escala))
    canvas.height = Math.max(1, Math.round(altura * escala))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    soltarVideo(video)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((resultado) => resolve(resultado), 'image/jpeg', 0.85)
    })
    if (!blob) throw new Error('capa')
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}

'use client'

import { Video } from 'lucide-react'
import MediaFillImage from '@/components/MediaFillImage'

/**
 * Grade só de reels. `url` é a capa JPEG.
 * @param {{
 *   posts: { id: string, url: string }[]
 *   onOpen: (index: number) => void
 * }} props
 */
export default function AbaVideos({ posts, onOpen }) {
  if (posts.length === 0) {
    return <p className="py-12 text-center text-sm text-gray-400">Nenhum vídeo publicado</p>
  }

  return (
    <div className="grid grid-cols-3 gap-1 px-1">
      {posts.map((p, idx) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onOpen(idx)}
          className="relative aspect-[9/16] overflow-hidden bg-black"
        >
          {p.url ? <MediaFillImage src={p.url} alt="" sizes="(max-width: 768px) 33vw, 200px" /> : null}
          <span className="absolute right-1 top-1 rounded-full bg-black/55 p-1 text-white">
            <Video size={12} aria-hidden />
          </span>
        </button>
      ))}
    </div>
  )
}

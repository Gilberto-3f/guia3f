'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { normalizarUrlMidiaSupabase } from '@/lib/imagemPublica'
import AbaVideos from '@/components/perfil/AbaVideos'
import ModalFoto from '@/components/perfil/ModalFoto'

/**
 * Vídeos publicados como esta empresa (tipo `video`).
 * @param {{
 *   empresaUsuarioId: string | null
 *   empresaId?: string | null
 *   nomeFantasia: string
 *   nomeUsuario: string
 *   fotoPerfilUrl: string | null
 * }} props
 */
export default function AbaVideosEmpresa({
  empresaUsuarioId,
  empresaId = null,
  nomeFantasia,
  nomeUsuario,
  fotoPerfilUrl,
}) {
  const [items, setItems] = useState(/** @type {object[]} */ ([]))
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [meuId, setMeuId] = useState(/** @type {string | null} */ (null))
  const [modal, setModal] = useState(/** @type {{ aberto: boolean, i: number }} */ ({ aberto: false, i: 0 }))

  useEffect(() => {
    const run = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      setMeuId(session?.user?.id ?? null)
    }
    void run()
  }, [])

  const carregar = useCallback(async () => {
    if (!empresaUsuarioId) {
      setItems([])
      setLoading(false)
      setErro('')
      return
    }
    setLoading(true)
    setErro('')
    try {
      const { data, error } = await supabase
        .from('posts')
        .select(
          'id, conteudo_url, foto_url, poster_url, tipo, texto, total_curtidas, total_comentarios, total_compartilhamentos, total_reposts, post_original_id, created_at',
        )
        .eq('autor_id', empresaUsuarioId)
        .eq('autor_tipo', 'empresa')
        .is('deleted_at', null)
        .is('post_original_id', null)
        .eq('tipo', 'video')
        .order('created_at', { ascending: false })

      if (error) {
        setErro(error.message)
        setItems([])
        return
      }

      const rows =
        data
          ?.map((p) => {
            const midia = p.conteudo_url != null ? String(p.conteudo_url).trim() : ''
            const poster =
              (p.poster_url != null && String(p.poster_url).trim()) ||
              (p.foto_url != null && String(p.foto_url).trim()) ||
              ''
            if (!midia) return null
            return {
              id: String(p.id),
              url: poster,
              midiaUrl: midia,
              posterUrl: poster || null,
              texto: p.texto != null ? String(p.texto) : null,
              created_at: String(p.created_at ?? ''),
              tipo: 'video',
              total_curtidas: Number(p.total_curtidas) || 0,
              total_comentarios: Number(p.total_comentarios) || 0,
              total_compartilhamentos: Number(p.total_compartilhamentos) || 0,
              total_reposts: Number(p.total_reposts) || 0,
              post_original_id: p.post_original_id != null ? String(p.post_original_id) : null,
            }
          })
          .filter((x) => x != null) ?? []
      setItems(rows)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar vídeos')
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [empresaUsuarioId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  useEffect(() => {
    const onReload = () => {
      void carregar()
    }
    window.addEventListener('guia-empresa-publicacoes-reload', onReload)
    return () => window.removeEventListener('guia-empresa-publicacoes-reload', onReload)
  }, [carregar])

  const patchVideo = useCallback((postId, updates) => {
    setItems((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              total_curtidas: updates.total_curtidas ?? p.total_curtidas,
              total_comentarios: updates.total_comentarios ?? p.total_comentarios,
            }
          : p,
      ),
    )
  }, [])

  if (!empresaUsuarioId) {
    return <p className="py-10 text-center text-sm text-gray-500">Vídeos indisponíveis para esta empresa.</p>
  }

  if (loading) {
    return (
      <div className="py-10 text-center text-sm text-gray-400">
        <div className="animate-pulse">Carregando vídeos…</div>
      </div>
    )
  }

  if (erro) {
    return (
      <p className="rounded-lg bg-amber-50 p-3 text-center text-sm text-amber-900">
        Não foi possível carregar os vídeos. {erro}
      </p>
    )
  }

  return (
    <>
      <div className="bg-gray-50 pt-2 pb-0">
        <AbaVideos posts={items} onOpen={(i) => setModal({ aberto: true, i })} />
      </div>
      <ModalFoto
        posts={items}
        indiceInicial={modal.i}
        aberto={modal.aberto}
        onFechar={() => setModal((m) => ({ ...m, aberto: false }))}
        meuUsuarioId={meuId}
        autor={{
          nome: nomeFantasia,
          username: nomeUsuario,
          foto_perfil_url: fotoPerfilUrl ? normalizarUrlMidiaSupabase(fotoPerfilUrl) : null,
          usuario_id: empresaUsuarioId,
          empresa_id: empresaId != null ? String(empresaId) : '',
          role: 'empresa',
        }}
        onPatchPost={patchVideo}
        onRemovePost={(postId) => setItems((prev) => prev.filter((p) => p.id !== postId))}
      />
    </>
  )
}

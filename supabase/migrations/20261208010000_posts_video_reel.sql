-- Capa e duração do reel. O MP4 continua em posts.conteudo_url; o feed segue sem este tipo até o player.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS poster_url TEXT,
  ADD COLUMN IF NOT EXISTS duracao_segundos INTEGER;

COMMENT ON COLUMN public.posts.poster_url IS 'Capa JPEG do vídeo (tipo video).';
COMMENT ON COLUMN public.posts.duracao_segundos IS 'Duração do vídeo em segundos (até 90).';

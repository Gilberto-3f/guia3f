-- Lojas fora da tríplice fronteira: sessão do catálogo escrita pela empresa.
-- Não entra em produto_categorias (lista fixa do comparador de CDE).

ALTER TABLE public.produtos
ADD COLUMN IF NOT EXISTS categoria_livre TEXT,
ADD COLUMN IF NOT EXISTS subcategoria_livre TEXT;

COMMENT ON COLUMN public.produtos.categoria_livre IS
  'Nome da sessão do catálogo quando a loja não usa a lista fixa (fora da tríplice fronteira).';

COMMENT ON COLUMN public.produtos.subcategoria_livre IS
  'Subcategoria em texto, no mesmo cadastro da categoria livre.';

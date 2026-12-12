-- Aviso no Mensageiro ECOSSISTEMA para documentos já enviados e ainda em análise,
-- quando a conversa de verificação ainda não existe.
-- Não reabre cadastro já avisado (texto "solicitou verificação de cadastro").

CREATE OR REPLACE FUNCTION public.backfill_aviso_verificacao_cadastro(
  p_usuario_id uuid,
  p_membro_tipo text,
  p_eco uuid,
  p_nome text,
  p_quando timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_canal uuid;
  v_conversa uuid;
  v_texto text;
  v_handle text;
BEGIN
  IF p_usuario_id IS NULL OR p_eco IS NULL OR p_quando IS NULL THEN
    RETURN;
  END IF;
  IF p_membro_tipo NOT IN ('profissional', 'empresa') THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ecossistema_mensagens m
    INNER JOIN public.ecossistema_conversas c ON c.id = m.conversa_id
    WHERE c.membro_usuario_id = p_usuario_id
      AND m.texto ILIKE '%solicitou verificação de cadastro%'
  ) THEN
    RETURN;
  END IF;

  BEGIN
    PERFORM public.garantir_canais_ecossistema(p_eco);
  EXCEPTION
    WHEN OTHERS THEN
      NULL;
  END;

  SELECT c.id
    INTO v_canal
  FROM public.canais c
  WHERE c.ecossistema_id = p_eco
    AND c.tipo_publico = 'admin'
    AND c.ativo IS TRUE
    AND c.empresa_id IS NULL
    AND upper(btrim(c.nome)) IN ('MENSAGEIRO ECOSSISTEMA', 'MENSAGEIRO ADM')
  ORDER BY CASE WHEN upper(btrim(c.nome)) = 'MENSAGEIRO ECOSSISTEMA' THEN 0 ELSE 1 END
  LIMIT 1;

  v_handle := NULLIF(regexp_replace(btrim(coalesce(p_nome, '')), '^@+', ''), '');
  IF v_handle IS NULL THEN
    v_handle := 'usuario';
  END IF;
  v_texto := format(
    'Usuário @%s solicitou verificação de cadastro (novo cliente) no dia %s.',
    v_handle,
    to_char(p_quando AT TIME ZONE 'America/Sao_Paulo', 'DD/MM')
  );

  SELECT c.id
    INTO v_conversa
  FROM public.ecossistema_conversas c
  WHERE c.membro_usuario_id = p_usuario_id
    AND c.ecossistema_id = p_eco
    AND c.status = 'aberta'
  ORDER BY c.updated_at DESC
  LIMIT 1;

  IF v_conversa IS NULL THEN
    BEGIN
      INSERT INTO public.ecossistema_conversas (
        membro_usuario_id,
        membro_tipo,
        status,
        urgente,
        alerta_urgente_visto,
        assunto,
        ecossistema_id
      ) VALUES (
        p_usuario_id,
        p_membro_tipo,
        'aberta',
        false,
        false,
        'Verificação de cadastro',
        p_eco
      )
      RETURNING id INTO v_conversa;
    EXCEPTION
      WHEN unique_violation THEN
        SELECT c.id
          INTO v_conversa
        FROM public.ecossistema_conversas c
        WHERE c.membro_usuario_id = p_usuario_id
          AND c.ecossistema_id = p_eco
          AND c.status = 'aberta'
        LIMIT 1;
    END;
  END IF;

  IF v_conversa IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.ecossistema_mensagens (conversa_id, remetente_id, texto)
  VALUES (v_conversa, p_usuario_id, v_texto);

  UPDATE public.ecossistema_conversas
  SET updated_at = now(),
      assunto = COALESCE(NULLIF(btrim(assunto), ''), 'Verificação de cadastro')
  WHERE id = v_conversa;

  IF v_canal IS NOT NULL THEN
    INSERT INTO public.mensagens_canal (canal_id, remetente_id, texto, pais)
    VALUES (v_canal, p_usuario_id, v_texto, 'geral');
  END IF;
END;
$$;

DO $$
DECLARE
  r record;
  v_cidade uuid;
  v_eco uuid;
BEGIN
  FOR r IN
    SELECT
      p.id AS perfil_id,
      p.usuario_id,
      COALESCE(NULLIF(btrim(p.nome_usuario), ''), NULLIF(btrim(p.nome_completo), '')) AS nome,
      p.documentos_enviados_em,
      p.cidade_atuacao
    FROM public.profissionais p
    WHERE p.usuario_id IS NOT NULL
      AND p.documentos_enviados_em IS NOT NULL
      AND p.status = 'aguardando_analise'
  LOOP
    v_cidade := public.eco_canais_id_por_cidade(
      public.primeira_cidade_atuacao_eco(to_jsonb(r.cidade_atuacao))
    );

    SELECT l.ecossistema_id
      INTO v_eco
    FROM public.profissional_ecossistemas l
    WHERE l.profissional_id = r.perfil_id
      AND v_cidade IS NOT NULL
      AND l.ecossistema_id = v_cidade
    LIMIT 1;

    IF v_eco IS NULL THEN
      SELECT l.ecossistema_id
        INTO v_eco
      FROM public.profissional_ecossistemas l
      WHERE l.profissional_id = r.perfil_id
      ORDER BY l.created_at DESC NULLS LAST
      LIMIT 1;
    END IF;

    IF v_eco IS NULL THEN
      v_eco := v_cidade;
    END IF;

    PERFORM public.backfill_aviso_verificacao_cadastro(
      r.usuario_id,
      'profissional',
      v_eco,
      r.nome,
      r.documentos_enviados_em
    );
  END LOOP;

  FOR r IN
    SELECT
      e.id AS perfil_id,
      e.usuario_id,
      NULLIF(btrim(e.nome_usuario), '') AS nome,
      e.documentos_enviados_em,
      e.cidade
    FROM public.empresas e
    WHERE e.usuario_id IS NOT NULL
      AND e.documentos_enviados_em IS NOT NULL
      AND COALESCE(e.docs_verificado, false) = false
      AND e.status IS DISTINCT FROM 'aprovado'
  LOOP
    v_cidade := public.eco_canais_id_por_cidade(r.cidade);

    SELECT l.ecossistema_id
      INTO v_eco
    FROM public.empresa_ecossistemas l
    WHERE l.empresa_id = r.perfil_id
      AND v_cidade IS NOT NULL
      AND l.ecossistema_id = v_cidade
    LIMIT 1;

    IF v_eco IS NULL THEN
      SELECT l.ecossistema_id
        INTO v_eco
      FROM public.empresa_ecossistemas l
      WHERE l.empresa_id = r.perfil_id
      ORDER BY l.created_at DESC NULLS LAST
      LIMIT 1;
    END IF;

    IF v_eco IS NULL THEN
      v_eco := v_cidade;
    END IF;

    PERFORM public.backfill_aviso_verificacao_cadastro(
      r.usuario_id,
      'empresa',
      v_eco,
      r.nome,
      r.documentos_enviados_em
    );
  END LOOP;
END;
$$;

DROP FUNCTION public.backfill_aviso_verificacao_cadastro(uuid, text, uuid, text, timestamptz);

-- Cobertura configurável para profissionais em diferentes municípios.
-- Execute depois de supabase-schema.sql, supabase-marketplace-migration.sql
-- e supabase-categorias-migration.sql.
BEGIN;

CREATE TABLE IF NOT EXISTS public.profissional_areas_atendimento (
  profissional_id UUID NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
  estado TEXT NOT NULL CHECK (estado IN (
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
    'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
  )),
  cidade TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(cidade)) BETWEEN 2 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profissional_id, estado, cidade)
);

CREATE INDEX IF NOT EXISTS profissional_areas_busca_idx
  ON public.profissional_areas_atendimento (estado, LOWER(BTRIM(cidade)), profissional_id);

CREATE INDEX IF NOT EXISTS profissional_areas_profissional_local_idx
  ON public.profissional_areas_atendimento
    (profissional_id, estado, LOWER(BTRIM(cidade)));

CREATE INDEX IF NOT EXISTS profissionais_user_id_idx
  ON public.profissionais (user_id);

ALTER TABLE public.profissional_areas_atendimento ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS profissional_areas_leitura_autenticados ON public.profissional_areas_atendimento;
CREATE POLICY profissional_areas_leitura_autenticados
  ON public.profissional_areas_atendimento FOR SELECT TO authenticated USING (TRUE);
REVOKE ALL ON public.profissional_areas_atendimento FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profissional_areas_atendimento TO authenticated;

CREATE OR REPLACE FUNCTION public.listar_areas_atendimento_profissional()
RETURNS TABLE (estado TEXT, cidade TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profissional_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação necessária'; END IF;
  SELECT p.id INTO v_profissional_id
  FROM public.profissionais p WHERE p.user_id = auth.uid();
  IF v_profissional_id IS NULL THEN RAISE EXCEPTION 'Perfil profissional não encontrado'; END IF;

  RETURN QUERY
  SELECT a.estado, a.cidade
  FROM public.profissional_areas_atendimento a
  WHERE a.profissional_id = v_profissional_id
  ORDER BY a.estado, a.cidade;
END;
$$;

CREATE OR REPLACE FUNCTION public.salvar_areas_atendimento_profissional(p_areas JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profissional_id UUID;
  v_areas_invalidas BOOLEAN;
  v_total INT;
  v_distintas INT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação necessária'; END IF;
  IF p_areas IS NULL OR jsonb_typeof(p_areas) <> 'array' THEN
    RAISE EXCEPTION 'A lista de áreas precisa ser um conjunto de municípios';
  END IF;
  IF jsonb_array_length(p_areas) > 30 THEN
    RAISE EXCEPTION 'Selecione no máximo 30 municípios';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_areas) item
    WHERE jsonb_typeof(item) <> 'object'
      OR COALESCE(item->>'estado', '') NOT IN (
        'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
        'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
      )
      OR CHAR_LENGTH(BTRIM(COALESCE(item->>'cidade', ''))) NOT BETWEEN 2 AND 100
  ) INTO v_areas_invalidas;
  IF v_areas_invalidas THEN RAISE EXCEPTION 'Confira a UF e o nome de cada município'; END IF;

  SELECT COUNT(*), COUNT(DISTINCT UPPER(BTRIM(item->>'estado')) || '/' || LOWER(BTRIM(item->>'cidade')))
    INTO v_total, v_distintas
  FROM jsonb_array_elements(p_areas) item;
  IF v_total <> v_distintas THEN RAISE EXCEPTION 'Remova municípios repetidos da lista'; END IF;

  SELECT p.id INTO v_profissional_id
  FROM public.profissionais p WHERE p.user_id = auth.uid() FOR UPDATE;
  IF v_profissional_id IS NULL THEN RAISE EXCEPTION 'Perfil profissional não encontrado'; END IF;

  DELETE FROM public.profissional_areas_atendimento WHERE profissional_id = v_profissional_id;
  INSERT INTO public.profissional_areas_atendimento (profissional_id, estado, cidade)
  SELECT v_profissional_id, UPPER(BTRIM(item->>'estado')), BTRIM(item->>'cidade')
  FROM jsonb_array_elements(p_areas) item;
END;
$$;

-- Regra única para pedidos abertos. Pedido direcionado a favorito é exclusivo
-- desse profissional, desde que ele tenha a especialidade.
CREATE OR REPLACE FUNCTION public.profissional_pode_ver_pedido(
  p_pedido_id UUID,
  p_profissional_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pedidos pedido
    JOIN public.profissionais profissional
      ON profissional.id = p_profissional_id
    WHERE pedido.id = p_pedido_id
      AND pedido.status = 'aberto'
      AND profissional.user_id IS NOT NULL
      AND profissional.disponivel = TRUE
      AND EXISTS (
        SELECT 1
        FROM public.profiles perfil_profissional
        WHERE perfil_profissional.id = profissional.user_id
          AND perfil_profissional.tipo = 'profissional'
      )
      AND EXISTS (
        SELECT 1
        FROM public.profissional_categorias especialidade
        WHERE especialidade.profissional_id = profissional.id
          AND especialidade.categoria_slug = pedido.categoria
      )
      AND (
        (
          pedido.profissional_preferido_id = profissional.id
          AND EXISTS (
            SELECT 1
            FROM public.profissionais_favoritos favorito
            WHERE favorito.cliente_id = pedido.cliente_id
              AND favorito.profissional_id = profissional.id
          )
        )
        OR (
          pedido.profissional_preferido_id IS NULL
          AND (
            EXISTS (
              SELECT 1
              FROM public.profissional_areas_atendimento area
              WHERE area.profissional_id = profissional.id
                AND area.estado = UPPER(BTRIM(pedido.estado))
                AND LOWER(BTRIM(area.cidade)) = LOWER(BTRIM(pedido.cidade))
            )
            OR (
              NOT EXISTS (
                SELECT 1
                FROM public.profissional_areas_atendimento area
                WHERE area.profissional_id = profissional.id
              )
              AND EXISTS (
                SELECT 1
                FROM public.profiles perfil
                WHERE perfil.id = profissional.user_id
                  AND UPPER(BTRIM(perfil.estado)) = UPPER(BTRIM(pedido.estado))
                  AND LOWER(BTRIM(perfil.cidade)) = LOWER(BTRIM(pedido.cidade))
              )
            )
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.profissional_pode_ver_pedido(UUID, UUID)
  FROM PUBLIC, anon, authenticated;

-- O wrapper descobre o profissional autenticado; o chamador não pode escolher outro ID.
CREATE OR REPLACE FUNCTION public.pode_ver_pedido(p_pedido_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profissionais profissional
    WHERE profissional.user_id = (SELECT auth.uid())
      AND public.profissional_pode_ver_pedido(p_pedido_id, profissional.id)
  );
$$;

REVOKE ALL ON FUNCTION public.pode_ver_pedido(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_pedido(UUID) TO authenticated;

-- Fotos públicas para orçamento seguem a mesma regra; após aceite, só o profissional
-- da proposta aceita mantém acesso. O cliente dono sempre pode consultar suas fotos.
CREATE OR REPLACE FUNCTION public.pode_acessar_fotos_pedido(p_pedido_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pedidos pedido
    WHERE pedido.id = p_pedido_id
      AND pedido.cliente_id = (SELECT auth.uid())
  )
  OR public.pode_ver_pedido(p_pedido_id)
  OR EXISTS (
    SELECT 1
    FROM public.pedidos pedido
    JOIN public.orcamentos orcamento ON orcamento.pedido_id = pedido.id
    JOIN public.profissionais profissional ON profissional.id = orcamento.profissional_id
    WHERE pedido.id = p_pedido_id
      AND orcamento.status = 'aceito'
      AND pedido.status IN ('agendado', 'em_execucao', 'disputa')
      AND profissional.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.pode_acessar_fotos_pedido(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_fotos_pedido(UUID) TO authenticated;

DROP POLICY IF EXISTS pedidos_read_owner_or_open ON public.pedidos;
CREATE POLICY pedidos_read_owner_or_open
  ON public.pedidos FOR SELECT TO authenticated
  USING (
    cliente_id = (SELECT auth.uid())
    OR (status = 'aberto' AND public.pode_ver_pedido(id))
    OR (status IN ('agendado', 'em_execucao', 'concluido', 'disputa') AND public.pode_acessar_pedido(id))
  );

-- Pedidos só podem ser criados pelo cliente autenticado, em estado inicial,
-- com categoria ativa; pedidos direcionados exigem favorito e especialidade.
DROP POLICY IF EXISTS pedidos_insert_client ON public.pedidos;
CREATE POLICY pedidos_insert_client
  ON public.pedidos FOR INSERT TO authenticated
  WITH CHECK (
    cliente_id = (SELECT auth.uid())
    AND status = 'aberto'
    AND EXISTS (
      SELECT 1
      FROM public.profiles perfil
      WHERE perfil.id = (SELECT auth.uid())
        AND perfil.tipo = 'cliente'
    )
    AND EXISTS (
      SELECT 1
      FROM public.categorias_servico categoria
      WHERE categoria.slug = pedidos.categoria
        AND categoria.ativo = TRUE
    )
    AND (
      profissional_preferido_id IS NULL
      OR (
        EXISTS (
          SELECT 1
          FROM public.profissionais_favoritos favorito
          WHERE favorito.cliente_id = (SELECT auth.uid())
            AND favorito.profissional_id = pedidos.profissional_preferido_id
        )
        AND EXISTS (
          SELECT 1
          FROM public.profissional_categorias especialidade
          WHERE especialidade.profissional_id = pedidos.profissional_preferido_id
            AND especialidade.categoria_slug = pedidos.categoria
        )
      )
    )
  );

-- Propostas só podem ser inseridas como pendentes por profissional autorizado
-- pela regra única, com categoria ativa e limites de valor compatíveis com o app.
DROP POLICY IF EXISTS orcamentos_insert_professional ON public.orcamentos;
CREATE POLICY orcamentos_insert_professional
  ON public.orcamentos FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pendente'
    AND valor BETWEEN 0.01 AND 1000000
    AND valor_hora BETWEEN 0.01 AND 10000
    AND horas_estimadas BETWEEN 0.25 AND 500
    AND custo_materiais BETWEEN 0 AND 1000000
    AND custo_deslocamento BETWEEN 0 AND 100000
    AND ROUND(valor, 2) = ROUND(
      valor_hora * horas_estimadas + custo_materiais + custo_deslocamento,
      2
    )
    AND CHAR_LENGTH(BTRIM(prazo)) BETWEEN 1 AND 120
    AND CHAR_LENGTH(BTRIM(descricao)) BETWEEN 10 AND 2000
    AND EXISTS (
      SELECT 1
      FROM public.profissionais profissional
      JOIN public.pedidos pedido ON pedido.id = orcamentos.pedido_id
      JOIN public.categorias_servico categoria ON categoria.slug = pedido.categoria
      WHERE profissional.id = orcamentos.profissional_id
        AND profissional.user_id = (SELECT auth.uid())
        AND pedido.status = 'aberto'
        AND categoria.ativo = TRUE
        AND (
          pedido.profissional_preferido_id IS NULL
          OR pedido.profissional_preferido_id = profissional.id
        )
        AND public.pode_ver_pedido(pedido.id)
    )
  );

-- A policy do bucket chama a função que usa a mesma regra de visibilidade.
DROP POLICY IF EXISTS obrafacil_pedido_fotos_select ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'obrafacil-pedidos'
    AND CASE
      WHEN SPLIT_PART(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN public.pode_acessar_fotos_pedido(SPLIT_PART(name, '/', 1)::UUID)
      ELSE FALSE
    END
  );

REVOKE ALL ON FUNCTION public.listar_areas_atendimento_profissional() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_areas_atendimento_profissional() TO authenticated;
REVOKE ALL ON FUNCTION public.salvar_areas_atendimento_profissional(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_areas_atendimento_profissional(JSONB) TO authenticated;

COMMIT;

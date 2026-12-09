-- Catálogo extensível de serviços e especialidades múltiplas.
-- Rode depois de supabase-schema.sql e das migrações anteriores do ObraFácil.
BEGIN;

CREATE TABLE IF NOT EXISTS public.categorias_servico (
  slug TEXT PRIMARY KEY CHECK (slug ~ '^[a-z0-9_]{2,60}$'),
  nome TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(nome)) BETWEEN 2 AND 100),
  grupo TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(grupo)) BETWEEN 2 AND 80),
  descricao TEXT NOT NULL DEFAULT '',
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ordem INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.categorias_servico (slug, nome, grupo, descricao, ordem) VALUES
  ('encanador', 'Encanador', 'Instalações', 'Vazamentos, torneiras e instalações', 10),
  ('eletricista', 'Eletricista', 'Instalações', 'Tomadas, disjuntores e iluminação', 20),
  ('pedreiro', 'Pedreiro', 'Obras e reformas', 'Reparos, reformas e alvenaria', 30),
  ('pintor', 'Pintor', 'Acabamento', 'Pintura interna e externa', 40),
  ('azulejista', 'Azulejista e revestimentos', 'Acabamento', 'Pisos, azulejos, rejunte e revestimentos', 50),
  ('gesseiro', 'Gesseiro', 'Acabamento', 'Forros, sancas e reparos em gesso', 60),
  ('drywall', 'Instalador de drywall', 'Acabamento', 'Paredes e forros em drywall', 70),
  ('telhadista', 'Telhadista', 'Telhado e impermeabilização', 'Reparo e instalação de telhados', 80),
  ('calheiro', 'Instalador de calhas', 'Telhado e impermeabilização', 'Calhas, rufos e condutores', 90),
  ('impermeabilizador', 'Impermeabilizador', 'Telhado e impermeabilização', 'Proteção contra infiltrações e umidade', 100),
  ('marceneiro', 'Marceneiro', 'Madeira e móveis', 'Móveis planejados, reparos e ajustes', 110),
  ('carpinteiro', 'Carpinteiro', 'Madeira e móveis', 'Estruturas, portas e serviços em madeira', 120),
  ('montador_de_moveis', 'Montador de móveis', 'Madeira e móveis', 'Montagem, desmontagem e instalação de móveis', 130),
  ('serralheiro', 'Serralheiro', 'Metais e vidros', 'Portões, grades e estruturas metálicas', 140),
  ('soldador', 'Soldador', 'Metais e vidros', 'Soldagem e reparo de peças metálicas', 150),
  ('vidraceiro', 'Vidraceiro', 'Metais e vidros', 'Instalação e reparo de vidros e espelhos', 160),
  ('ar_condicionado', 'Ar-condicionado e climatização', 'Instalações', 'Instalação, limpeza e manutenção', 170),
  ('instalador_eletrodomesticos', 'Instalador de eletrodomésticos', 'Instalações', 'Instalação de equipamentos residenciais', 180),
  ('chaveiro', 'Chaveiro', 'Segurança residencial', 'Chaves, fechaduras e abertura de portas', 190),
  ('jardineiro', 'Jardineiro e paisagista', 'Área externa', 'Jardins, plantio e manutenção externa', 200),
  ('piscineiro', 'Piscineiro', 'Área externa', 'Limpeza e manutenção de piscinas', 210),
  ('limpeza_pos_obra', 'Limpeza pós-obra', 'Limpeza', 'Limpeza pesada após reforma ou construção', 220),
  ('dedetizador', 'Dedetizador', 'Limpeza', 'Controle de pragas e aplicação especializada', 230),
  ('mudanca_frete', 'Mudanças e fretes', 'Transporte e montagem', 'Transporte local, carga e descarga', 240)
ON CONFLICT (slug) DO UPDATE SET
  nome = EXCLUDED.nome,
  grupo = EXCLUDED.grupo,
  descricao = EXCLUDED.descricao,
  ordem = EXCLUDED.ordem;

ALTER TABLE public.profissionais DROP CONSTRAINT IF EXISTS profissionais_categoria_check;
ALTER TABLE public.profissionais DROP CONSTRAINT IF EXISTS profissionais_categoria_fkey;
ALTER TABLE public.profissionais
  ADD CONSTRAINT profissionais_categoria_fkey
  FOREIGN KEY (categoria) REFERENCES public.categorias_servico(slug) ON UPDATE CASCADE;

ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS pedidos_categoria_fkey;
ALTER TABLE public.pedidos
  ADD CONSTRAINT pedidos_categoria_fkey
  FOREIGN KEY (categoria) REFERENCES public.categorias_servico(slug) ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS public.profissional_categorias (
  profissional_id UUID NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
  categoria_slug TEXT NOT NULL REFERENCES public.categorias_servico(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profissional_id, categoria_slug)
);

INSERT INTO public.profissional_categorias (profissional_id, categoria_slug)
SELECT id, categoria FROM public.profissionais WHERE categoria IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS profissional_categorias_slug_idx
  ON public.profissional_categorias (categoria_slug, profissional_id);

ALTER TABLE public.categorias_servico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profissional_categorias ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS categorias_servico_leitura_ativas ON public.categorias_servico;
CREATE POLICY categorias_servico_leitura_ativas
  ON public.categorias_servico FOR SELECT TO anon, authenticated USING (ativo = TRUE);

DROP POLICY IF EXISTS profissional_categorias_leitura ON public.profissional_categorias;
CREATE POLICY profissional_categorias_leitura
  ON public.profissional_categorias FOR SELECT TO authenticated USING (TRUE);

-- Evita que uma consulta direta pela API mostre pedidos de outra categoria
-- ou de outro município a um profissional que não pode atendê-los.
DROP POLICY IF EXISTS pedidos_read_owner_or_open ON public.pedidos;
CREATE POLICY pedidos_read_owner_or_open
  ON public.pedidos FOR SELECT TO authenticated
  USING (
    cliente_id = (SELECT auth.uid())
    OR (
      status = 'aberto'
      AND EXISTS (
        SELECT 1
        FROM public.profissional_categorias pc
        JOIN public.profissionais pro ON pro.id = pc.profissional_id
        JOIN public.profiles perfil ON perfil.id = pro.user_id
        WHERE pro.user_id = (SELECT auth.uid())
          AND pro.disponivel = TRUE
          AND pc.categoria_slug = pedidos.categoria
          AND (
            pedidos.profissional_preferido_id = pro.id
            OR (
              pedidos.profissional_preferido_id IS NULL
              AND UPPER(BTRIM(perfil.estado)) = UPPER(BTRIM(pedidos.estado))
              AND LOWER(BTRIM(perfil.cidade)) = LOWER(BTRIM(pedidos.cidade))
            )
          )
      )
    )
    OR (status IN ('agendado', 'em_execucao', 'concluido', 'disputa') AND public.pode_acessar_pedido(id))
  );

DROP POLICY IF EXISTS pedidos_insert_client ON public.pedidos;
CREATE POLICY pedidos_insert_client
  ON public.pedidos FOR INSERT TO authenticated
  WITH CHECK (
    cliente_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.tipo = 'cliente'
    )
    AND (
      profissional_preferido_id IS NULL
      OR (
        EXISTS (
          SELECT 1 FROM public.profissionais_favoritos f
          WHERE f.cliente_id = (SELECT auth.uid())
            AND f.profissional_id = pedidos.profissional_preferido_id
        )
        AND EXISTS (
          SELECT 1 FROM public.profissional_categorias pc
          WHERE pc.profissional_id = pedidos.profissional_preferido_id
            AND pc.categoria_slug = pedidos.categoria
        )
      )
    )
  );

DROP POLICY IF EXISTS orcamentos_insert_professional ON public.orcamentos;
CREATE POLICY orcamentos_insert_professional
  ON public.orcamentos FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profissionais pro
      JOIN public.profissional_categorias pc ON pc.profissional_id = pro.id
      WHERE pro.id = orcamentos.profissional_id
        AND pro.user_id = (SELECT auth.uid())
        AND pro.disponivel = TRUE
        AND pc.categoria_slug = (
          SELECT pedido.categoria FROM public.pedidos pedido
          WHERE pedido.id = orcamentos.pedido_id
        )
    )
    AND EXISTS (
      SELECT 1 FROM public.pedidos pedido
      WHERE pedido.id = orcamentos.pedido_id
        AND pedido.status = 'aberto'
        AND (pedido.profissional_preferido_id IS NULL OR pedido.profissional_preferido_id = orcamentos.profissional_id)
    )
  );

REVOKE ALL ON public.categorias_servico FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.profissional_categorias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.categorias_servico TO anon, authenticated;
GRANT SELECT ON public.profissional_categorias TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tipo TEXT := COALESCE(NEW.raw_user_meta_data->>'tipo', 'cliente');
  v_categoria TEXT;
  v_profissional_id UUID;
  v_categorias JSONB := NEW.raw_user_meta_data->'categorias';
BEGIN
  INSERT INTO public.profiles (id, tipo, nome, telefone, estado, cidade)
  VALUES (
    NEW.id,
    v_tipo,
    NULLIF(NEW.raw_user_meta_data->>'nome', ''),
    NULLIF(NEW.raw_user_meta_data->>'telefone', ''),
    NULLIF(UPPER(BTRIM(NEW.raw_user_meta_data->>'estado')), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'cidade'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_tipo = 'profissional' THEN
    v_categoria := NULLIF(NEW.raw_user_meta_data->>'categoria', '');
    IF v_categoria IS NULL AND jsonb_typeof(v_categorias) = 'array' THEN
      v_categoria := NULLIF(v_categorias->>0, '');
    END IF;

    INSERT INTO public.profissionais (user_id, categoria, descricao)
    VALUES (NEW.id, v_categoria, NULLIF(NEW.raw_user_meta_data->>'descricao', ''))
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_profissional_id;

    IF v_profissional_id IS NULL THEN
      SELECT id INTO v_profissional_id FROM public.profissionais WHERE user_id = NEW.id LIMIT 1;
    END IF;

    IF v_profissional_id IS NOT NULL AND jsonb_typeof(v_categorias) = 'array' THEN
      FOR v_categoria IN SELECT jsonb_array_elements_text(v_categorias)
      LOOP
        INSERT INTO public.profissional_categorias (profissional_id, categoria_slug)
        SELECT v_profissional_id, c.slug
        FROM public.categorias_servico c
        WHERE c.slug = v_categoria AND c.ativo
        ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;

    IF v_profissional_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.profissional_categorias pc WHERE pc.profissional_id = v_profissional_id
    ) THEN
      INSERT INTO public.profissional_categorias (profissional_id, categoria_slug)
      SELECT v_profissional_id, c.slug FROM public.categorias_servico c
      WHERE c.slug = v_categoria AND c.ativo
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.atualizar_categorias_profissional(
  p_categorias TEXT[],
  p_descricao TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profissional_id UUID;
  v_total INT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação necessária'; END IF;
  IF p_categorias IS NULL OR CARDINALITY(p_categorias) < 1 OR CARDINALITY(p_categorias) > 10 THEN
    RAISE EXCEPTION 'Selecione de 1 a 10 especialidades';
  END IF;
  IF p_descricao IS NOT NULL AND CHAR_LENGTH(BTRIM(p_descricao)) > 800 THEN
    RAISE EXCEPTION 'A apresentação deve ter no máximo 800 caracteres';
  END IF;

  SELECT id INTO v_profissional_id
  FROM public.profissionais WHERE user_id = auth.uid() FOR UPDATE;
  IF v_profissional_id IS NULL THEN RAISE EXCEPTION 'Perfil profissional não encontrado'; END IF;

  SELECT COUNT(DISTINCT c.slug) INTO v_total
  FROM public.categorias_servico c
  WHERE c.ativo AND c.slug = ANY(p_categorias);
  IF v_total <> CARDINALITY(p_categorias) THEN
    RAISE EXCEPTION 'Uma ou mais especialidades não existem ou estão inativas';
  END IF;

  UPDATE public.profissionais
  SET categoria = p_categorias[1], descricao = NULLIF(BTRIM(p_descricao), '')
  WHERE id = v_profissional_id;

  DELETE FROM public.profissional_categorias WHERE profissional_id = v_profissional_id;
  INSERT INTO public.profissional_categorias (profissional_id, categoria_slug)
  SELECT v_profissional_id, categoria_slug FROM UNNEST(p_categorias) AS categorias(categoria_slug)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.atualizar_categorias_profissional(TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_categorias_profissional(TEXT[], TEXT) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'categorias_servico'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.categorias_servico';
  END IF;
END;
$$;

COMMIT;

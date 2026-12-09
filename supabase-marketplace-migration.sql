-- Extensão do fluxo de contratação, propostas detalhadas e anexos privados no chat.
-- Execute no SQL Editor depois do supabase-schema.sql e da migração de suporte.

BEGIN;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS modo_atendimento TEXT NOT NULL DEFAULT 'comparar';
ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS pedidos_modo_atendimento_check;
ALTER TABLE public.pedidos
  ADD CONSTRAINT pedidos_modo_atendimento_check CHECK (modo_atendimento IN ('rapido', 'comparar'));

ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS valor_hora NUMERIC;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS horas_estimadas NUMERIC;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS custo_materiais NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS custo_deslocamento NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS data_agendamento_proposto TIMESTAMPTZ;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS validade_em TIMESTAMPTZ;
ALTER TABLE public.orcamentos ALTER COLUMN validade_em SET DEFAULT (NOW() + INTERVAL '72 hours');
ALTER TABLE public.orcamentos DROP CONSTRAINT IF EXISTS orcamentos_valor_hora_check;
ALTER TABLE public.orcamentos DROP CONSTRAINT IF EXISTS orcamentos_horas_estimadas_check;
ALTER TABLE public.orcamentos DROP CONSTRAINT IF EXISTS orcamentos_custo_materiais_check;
ALTER TABLE public.orcamentos DROP CONSTRAINT IF EXISTS orcamentos_custo_deslocamento_check;
ALTER TABLE public.orcamentos
  ADD CONSTRAINT orcamentos_valor_hora_check CHECK (valor_hora IS NULL OR valor_hora >= 0),
  ADD CONSTRAINT orcamentos_horas_estimadas_check CHECK (horas_estimadas IS NULL OR horas_estimadas > 0),
  ADD CONSTRAINT orcamentos_custo_materiais_check CHECK (custo_materiais >= 0),
  ADD CONSTRAINT orcamentos_custo_deslocamento_check CHECK (custo_deslocamento >= 0);

ALTER TABLE public.mensagens ADD COLUMN IF NOT EXISTS anexo_path TEXT;
ALTER TABLE public.mensagens ADD COLUMN IF NOT EXISTS anexo_nome TEXT;
ALTER TABLE public.mensagens ADD COLUMN IF NOT EXISTS anexo_mime TEXT;
ALTER TABLE public.mensagens DROP CONSTRAINT IF EXISTS mensagens_conteudo_check;
ALTER TABLE public.mensagens
  ADD CONSTRAINT mensagens_conteudo_check CHECK (
    (CHAR_LENGTH(BTRIM(conteudo)) BETWEEN 1 AND 2000)
    OR (anexo_path IS NOT NULL AND CHAR_LENGTH(BTRIM(conteudo)) = 0)
  );

DROP POLICY IF EXISTS mensagens_insert_participants ON public.mensagens;
CREATE POLICY mensagens_insert_participants
  ON public.mensagens FOR INSERT TO authenticated
  WITH CHECK (
    remetente_id = (SELECT auth.uid())
    AND public.pode_acessar_conversa(pedido_id, profissional_id)
    AND (
      anexo_path IS NULL
      OR (
        SPLIT_PART(anexo_path, '/', 1)::UUID = pedido_id
        AND SPLIT_PART(anexo_path, '/', 2)::UUID = profissional_id
        AND SPLIT_PART(anexo_path, '/', 3) = (SELECT auth.uid())::TEXT
      )
    )
  );

CREATE OR REPLACE FUNCTION public.notificar_profissionais_de_pedido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT pro.user_id, NEW.id, 'pedido',
         CASE WHEN NEW.modo_atendimento = 'rapido' THEN 'Atendimento rápido solicitado' ELSE 'Novo pedido para comparar propostas' END,
         LEFT(NEW.descricao, 160)
  FROM public.profissionais pro
  WHERE pro.categoria = NEW.categoria
    AND pro.disponivel = TRUE
    AND (NEW.profissional_preferido_id IS NULL OR pro.id = NEW.profissional_preferido_id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notificar_mensagem_recebida()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_destinatario UUID;
BEGIN
  SELECT CASE
    WHEN pro.user_id = NEW.remetente_id THEN p.cliente_id
    ELSE pro.user_id
  END
  INTO v_destinatario
  FROM public.pedidos p
  JOIN public.profissionais pro ON pro.id = NEW.profissional_id
  WHERE p.id = NEW.pedido_id;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (v_destinatario, NEW.pedido_id, 'mensagem', 'Nova mensagem', COALESCE(NULLIF(LEFT(NEW.conteudo, 160), ''), 'Enviou um anexo.'));
  RETURN NEW;
END;
$$;

-- Gera PIN com aleatoriedade forte e distribuição uniforme entre 0000 e 9999.
CREATE OR REPLACE FUNCTION public.obrafacil_pin_aleatorio()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog
AS $$
DECLARE
  v_bytes BYTEA;
  v_numero BIGINT;
BEGIN
  LOOP
    v_bytes := decode(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8), 'hex');
    v_numero := get_byte(v_bytes, 0)::BIGINT * 16777216
      + get_byte(v_bytes, 1)::BIGINT * 65536
      + get_byte(v_bytes, 2)::BIGINT * 256
      + get_byte(v_bytes, 3)::BIGINT;
    EXIT WHEN v_numero < 4294960000;
  END LOOP;

  RETURN lpad((v_numero % 10000)::TEXT, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.obrafacil_pin_aleatorio() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.aceitar_orcamento(p_orcamento_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id UUID;
  v_servico_id UUID;
  v_data_agendamento TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT o.pedido_id, o.data_agendamento_proposto
    INTO v_pedido_id, v_data_agendamento
  FROM public.orcamentos o
  JOIN public.pedidos p ON p.id = o.pedido_id
  WHERE o.id = p_orcamento_id
    AND p.cliente_id = auth.uid()
    AND p.status IN ('aberto', 'em_orcamento')
    AND o.status = 'pendente'
    AND (o.validade_em IS NULL OR o.validade_em > NOW())
    AND (o.data_agendamento_proposto IS NULL OR o.data_agendamento_proposto > NOW())
  FOR UPDATE OF o, p;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Orçamento indisponível ou expirado para este cliente';
  END IF;

  UPDATE public.orcamentos
  SET status = CASE WHEN id = p_orcamento_id THEN 'aceito' ELSE 'recusado' END
  WHERE pedido_id = v_pedido_id AND status = 'pendente';

  UPDATE public.pedidos SET status = 'agendado' WHERE id = v_pedido_id;

  INSERT INTO public.servicos (pedido_id, orcamento_id, status, data_agendamento, codigo_confirmacao)
  VALUES (
    v_pedido_id,
    p_orcamento_id,
    'agendado',
    COALESCE(v_data_agendamento, NOW()),
    public.obrafacil_pin_aleatorio()
  )
  RETURNING id INTO v_servico_id;

  RETURN v_servico_id;
END;
$$;

REVOKE ALL ON FUNCTION public.aceitar_orcamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceitar_orcamento(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.estimativa_precos_obrafacil(
  p_categoria TEXT,
  p_estado TEXT DEFAULT NULL,
  p_cidade TEXT DEFAULT NULL
)
RETURNS TABLE (
  nivel TEXT,
  amostra BIGINT,
  valor_medio NUMERIC,
  valor_minimo NUMERIC,
  valor_maximo NUMERIC,
  valor_hora_media NUMERIC
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH propostas AS (
    SELECT o.valor, o.valor_hora, p.estado, p.cidade
    FROM public.orcamentos o
    JOIN public.pedidos p ON p.id = o.pedido_id
    WHERE o.status = 'aceito'
      AND p.status IN ('agendado', 'em_execucao', 'concluido')
      AND p.categoria = p_categoria
      AND o.valor > 0
  ), faixas AS (
    SELECT 'cidade'::TEXT AS nivel, COUNT(*)::BIGINT AS amostra,
           ROUND(AVG(valor), 2) AS valor_medio, ROUND(MIN(valor), 2) AS valor_minimo,
           ROUND(MAX(valor), 2) AS valor_maximo, ROUND(AVG(valor_hora), 2) AS valor_hora_media
    FROM propostas
    WHERE NULLIF(BTRIM(p_estado), '') IS NOT NULL
      AND NULLIF(BTRIM(p_cidade), '') IS NOT NULL
      AND UPPER(BTRIM(estado)) = UPPER(BTRIM(p_estado))
      AND LOWER(BTRIM(cidade)) = LOWER(BTRIM(p_cidade))
    HAVING COUNT(*) >= 5
    UNION ALL
    SELECT 'estado'::TEXT, COUNT(*)::BIGINT, ROUND(AVG(valor), 2), ROUND(MIN(valor), 2),
           ROUND(MAX(valor), 2), ROUND(AVG(valor_hora), 2)
    FROM propostas
    WHERE NULLIF(BTRIM(p_estado), '') IS NOT NULL
      AND UPPER(BTRIM(estado)) = UPPER(BTRIM(p_estado))
    HAVING COUNT(*) >= 5
    UNION ALL
    SELECT 'Brasil'::TEXT, COUNT(*)::BIGINT, ROUND(AVG(valor), 2), ROUND(MIN(valor), 2),
           ROUND(MAX(valor), 2), ROUND(AVG(valor_hora), 2)
    FROM propostas
    HAVING COUNT(*) >= 5
  )
  SELECT faixas.* FROM faixas
  ORDER BY CASE faixas.nivel WHEN 'cidade' THEN 1 WHEN 'estado' THEN 2 ELSE 3 END
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.estimativa_precos_obrafacil(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estimativa_precos_obrafacil(TEXT, TEXT, TEXT) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'obrafacil-chat',
  'obrafacil-chat',
  FALSE,
  6291456,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm', 'video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS obrafacil_chat_anexos_select ON storage.objects;
CREATE POLICY obrafacil_chat_anexos_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'obrafacil-chat'
    AND public.pode_acessar_conversa(SPLIT_PART(name, '/', 1)::UUID, SPLIT_PART(name, '/', 2)::UUID)
  );

DROP POLICY IF EXISTS obrafacil_chat_anexos_insert ON storage.objects;
CREATE POLICY obrafacil_chat_anexos_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'obrafacil-chat'
    AND SPLIT_PART(name, '/', 3) = (SELECT auth.uid())::TEXT
    AND public.pode_acessar_conversa(SPLIT_PART(name, '/', 1)::UUID, SPLIT_PART(name, '/', 2)::UUID)
  );

COMMIT;

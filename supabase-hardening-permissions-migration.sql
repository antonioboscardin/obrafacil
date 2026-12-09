-- Endurecimento final de grants, avaliações, propostas e anexos.
-- APLICAR SÓ DEPOIS do deploy do app que usa pedidos.bairro_regiao e
-- public.pedido_enderecos, e depois de aplicar a migração que remove
-- pedidos.localizacao. Também requer as migrações de categorias, áreas,
-- PIN, suporte e administração.
BEGIN;

-- Tabelas futuras criadas pelo role usado nas migrações começam sem acesso
-- automático para os papéis da API.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

DO $$
BEGIN
  IF pg_catalog.to_regclass('public.pedido_enderecos') IS NULL
     OR pg_catalog.to_regclass('public.profissional_areas_atendimento') IS NULL
     OR pg_catalog.to_regclass('public.categorias_servico') IS NULL THEN
    RAISE EXCEPTION 'Aplique primeiro as migrações de endereço, áreas e categorias';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pedidos'
      AND column_name = 'localizacao'
  ) THEN
    RAISE EXCEPTION 'Aplique esta migração somente depois do deploy e da remoção de pedidos.localizacao';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pedidos'
      AND column_name = 'bairro_regiao'
  ) THEN
    RAISE EXCEPTION 'Aplique primeiro a migração de pedidos.bairro_regiao';
  END IF;
END;
$$;

-- A view contém apenas dados de avaliação definidos como públicos.
CREATE OR REPLACE VIEW public.avaliacoes_publicas
WITH (security_barrier = TRUE)
AS
SELECT avaliacao.nota,
       avaliacao.comentario,
       avaliacao.created_at AS data,
       avaliacao.profissional_id AS profissional
FROM public.avaliacoes avaliacao;

DROP POLICY IF EXISTS avaliacoes_leitura_publica ON public.avaliacoes;
DROP POLICY IF EXISTS avaliacoes_select_cliente_propria ON public.avaliacoes;
CREATE POLICY avaliacoes_select_cliente_propria
  ON public.avaliacoes FOR SELECT TO authenticated
  USING (cliente_id = (SELECT auth.uid()));

-- As notificações pedido são únicas por pessoa e pedido. Mantém a mais recente
-- de cada grupo existente para que o índice único possa ser criado sem falhar.
WITH classificadas AS (
  SELECT id,
         pg_catalog.row_number() OVER (
           PARTITION BY usuario_id, pedido_id, tipo
           ORDER BY created_at DESC NULLS LAST, id DESC
         ) AS posicao
  FROM public.notificacoes
  WHERE tipo = 'pedido'
    AND pedido_id IS NOT NULL
)
DELETE FROM public.notificacoes notificacao
USING classificadas
WHERE classificadas.id = notificacao.id
  AND classificadas.posicao > 1;

CREATE UNIQUE INDEX IF NOT EXISTS notificacoes_pedido_usuario_tipo_unique
  ON public.notificacoes (usuario_id, pedido_id, tipo)
  WHERE tipo = 'pedido';

-- Mantém a regra atual de categoria, área e profissional direcionado; o índice
-- e ON CONFLICT tornam a função segura contra repetição do mesmo evento.
CREATE OR REPLACE FUNCTION public.notificar_profissionais_de_pedido()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT DISTINCT
    profissional.user_id,
    NEW.id,
    'pedido',
    CASE
      WHEN NEW.modo_atendimento = 'rapido' THEN 'Atendimento rápido solicitado'
      ELSE 'Novo pedido para comparar propostas'
    END,
    pg_catalog.left(NEW.descricao, 160)
  FROM public.profissional_categorias especialidade
  JOIN public.profissionais profissional
    ON profissional.id = especialidade.profissional_id
  WHERE especialidade.categoria_slug = NEW.categoria
    AND profissional.user_id IS NOT NULL
    AND profissional.disponivel = TRUE
    AND public.profissional_pode_ver_pedido(NEW.id, profissional.id)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notificar_profissionais_de_pedido()
  FROM PUBLIC, anon, authenticated;

-- O mesmo índice também cobre notificações de suporte e cancelamento. Essas
-- funções ignoram conflitos de forma explícita para não abortar a operação.
CREATE OR REPLACE FUNCTION public.abrir_chamado_suporte(
  p_pedido_id pg_catalog.uuid,
  p_assunto pg_catalog.text,
  p_detalhes pg_catalog.text
)
RETURNS pg_catalog.uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cliente_id pg_catalog.uuid;
  v_profissional_user_id pg_catalog.uuid;
  v_chamado_id pg_catalog.uuid;
  v_existente pg_catalog.uuid;
  v_destinatario pg_catalog.uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;
  IF p_assunto IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_assunto)) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Informe um assunto entre 3 e 120 caracteres';
  END IF;
  IF p_detalhes IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_detalhes)) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'Descreva o problema em 10 a 2.000 caracteres';
  END IF;

  SELECT pedido.cliente_id, profissional.user_id
    INTO v_cliente_id, v_profissional_user_id
  FROM public.pedidos pedido
  JOIN public.servicos servico ON servico.pedido_id = pedido.id
  JOIN public.orcamentos orcamento ON orcamento.id = servico.orcamento_id
  JOIN public.profissionais profissional ON profissional.id = orcamento.profissional_id
  WHERE pedido.id = p_pedido_id
    AND pedido.status IN ('agendado', 'em_execucao', 'disputa')
    AND servico.status IN ('agendado', 'em_execucao', 'aguardando_confirmacao')
    AND (pedido.cliente_id = auth.uid() OR profissional.user_id = auth.uid())
  FOR UPDATE OF pedido;

  IF v_cliente_id IS NULL OR v_profissional_user_id IS NULL THEN
    RAISE EXCEPTION 'Só participantes podem abrir chamados para pedidos em andamento';
  END IF;

  SELECT chamado.id INTO v_existente
  FROM public.chamados_suporte chamado
  WHERE chamado.pedido_id = p_pedido_id
    AND chamado.status IN ('aberto', 'em_analise')
  LIMIT 1;
  IF v_existente IS NOT NULL THEN
    RETURN v_existente;
  END IF;

  INSERT INTO public.chamados_suporte (pedido_id, solicitante_id, assunto, detalhes)
  VALUES (p_pedido_id, auth.uid(), pg_catalog.btrim(p_assunto), pg_catalog.btrim(p_detalhes))
  RETURNING id INTO v_chamado_id;

  UPDATE public.pedidos SET status = 'disputa' WHERE id = p_pedido_id;

  v_destinatario := CASE
    WHEN auth.uid() = v_cliente_id THEN v_profissional_user_id
    ELSE v_cliente_id
  END;
  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (
    v_destinatario,
    p_pedido_id,
    'pedido',
    'Chamado de suporte aberto',
    'Um participante abriu um chamado para este pedido. Confira a conversa e as atualizações.'
  )
  ON CONFLICT (usuario_id, pedido_id, tipo) WHERE tipo = 'pedido'
  DO UPDATE SET
    titulo = EXCLUDED.titulo,
    descricao = EXCLUDED.descricao,
    lida = FALSE,
    created_at = pg_catalog.now();

  RETURN v_chamado_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_chamado_suporte(p_chamado_id pg_catalog.uuid)
RETURNS pg_catalog.boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id pg_catalog.uuid;
  v_solicitante_id pg_catalog.uuid;
  v_chamado_status pg_catalog.text;
  v_cliente_id pg_catalog.uuid;
  v_profissional_user_id pg_catalog.uuid;
  v_service_status pg_catalog.text;
  v_destinatario pg_catalog.uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT chamado.pedido_id INTO v_pedido_id
  FROM public.chamados_suporte chamado
  WHERE chamado.id = p_chamado_id;
  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Chamado não encontrado';
  END IF;

  SELECT pedido.cliente_id, profissional.user_id, servico.status
    INTO v_cliente_id, v_profissional_user_id, v_service_status
  FROM public.pedidos pedido
  JOIN public.servicos servico ON servico.pedido_id = pedido.id
  JOIN public.orcamentos orcamento ON orcamento.id = servico.orcamento_id
  JOIN public.profissionais profissional ON profissional.id = orcamento.profissional_id
  WHERE pedido.id = v_pedido_id
  FOR UPDATE OF pedido;

  SELECT chamado.solicitante_id, chamado.status
    INTO v_solicitante_id, v_chamado_status
  FROM public.chamados_suporte chamado
  WHERE chamado.id = p_chamado_id
  FOR UPDATE OF chamado;

  IF v_solicitante_id IS NULL OR auth.uid() <> v_solicitante_id THEN
    RAISE EXCEPTION 'Somente quem abriu o chamado pode cancelá-lo';
  END IF;
  IF v_chamado_status NOT IN ('aberto', 'em_analise') THEN
    RAISE EXCEPTION 'Este chamado não pode mais ser cancelado';
  END IF;

  UPDATE public.chamados_suporte
  SET status = 'cancelado', cancelado_at = pg_catalog.now()
  WHERE id = p_chamado_id;

  UPDATE public.pedidos
  SET status = CASE
    WHEN v_service_status = 'agendado' THEN 'agendado'
    WHEN v_service_status = 'concluido' THEN 'concluido'
    ELSE 'em_execucao'
  END
  WHERE id = v_pedido_id AND status = 'disputa';

  v_destinatario := CASE
    WHEN auth.uid() = v_cliente_id THEN v_profissional_user_id
    ELSE v_cliente_id
  END;
  IF v_destinatario IS NOT NULL THEN
    INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
    VALUES (
      v_destinatario,
      v_pedido_id,
      'pedido',
      'Chamado cancelado',
      'Quem abriu o chamado cancelou a solicitação. Confira o status atualizado do serviço.'
    )
    ON CONFLICT (usuario_id, pedido_id, tipo) WHERE tipo = 'pedido'
    DO UPDATE SET
      titulo = EXCLUDED.titulo,
      descricao = EXCLUDED.descricao,
      lida = FALSE,
      created_at = pg_catalog.now();
  END IF;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_atualizar_chamado(
  p_chamado_id pg_catalog.uuid,
  p_status pg_catalog.text,
  p_observacao pg_catalog.text DEFAULT NULL
)
RETURNS pg_catalog.void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id pg_catalog.uuid;
  v_atual pg_catalog.text;
  v_servico_status pg_catalog.text;
  v_cliente_id pg_catalog.uuid;
  v_profissional_user_id pg_catalog.uuid;
  v_descricao pg_catalog.text;
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN
    RAISE EXCEPTION 'Acesso administrativo necessário';
  END IF;
  IF p_status NOT IN ('em_analise', 'resolvido') THEN
    RAISE EXCEPTION 'Status administrativo inválido';
  END IF;
  IF p_observacao IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_observacao)) > 2000 THEN
    RAISE EXCEPTION 'A observação deve ter até 2.000 caracteres';
  END IF;

  SELECT chamado.pedido_id, chamado.status INTO v_pedido_id, v_atual
  FROM public.chamados_suporte chamado
  WHERE chamado.id = p_chamado_id
  FOR UPDATE;
  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Chamado não encontrado';
  END IF;
  IF v_atual IN ('resolvido', 'cancelado') THEN
    RAISE EXCEPTION 'Este chamado já foi encerrado';
  END IF;

  SELECT pedido.cliente_id, profissional.user_id, servico_atual.status
    INTO v_cliente_id, v_profissional_user_id, v_servico_status
  FROM public.pedidos pedido
  LEFT JOIN LATERAL (
    SELECT servico.orcamento_id, servico.status
    FROM public.servicos servico
    WHERE servico.pedido_id = pedido.id
    ORDER BY servico.created_at DESC
    LIMIT 1
  ) servico_atual ON TRUE
  LEFT JOIN public.orcamentos orcamento
    ON orcamento.id = servico_atual.orcamento_id
  LEFT JOIN public.profissionais profissional
    ON profissional.id = orcamento.profissional_id
  WHERE pedido.id = v_pedido_id
  FOR UPDATE OF pedido;

  UPDATE public.chamados_suporte
  SET status = p_status,
      observacao_admin = NULLIF(pg_catalog.btrim(p_observacao), ''),
      resolvido_at = CASE WHEN p_status = 'resolvido' THEN pg_catalog.now() ELSE NULL END
  WHERE id = p_chamado_id;

  IF p_status = 'resolvido' THEN
    UPDATE public.pedidos
    SET status = CASE
      WHEN v_servico_status = 'concluido' THEN 'concluido'
      WHEN v_servico_status IN ('em_execucao', 'aguardando_confirmacao') THEN 'em_execucao'
      ELSE 'agendado'
    END
    WHERE id = v_pedido_id AND status = 'disputa';
    v_descricao := 'O chamado foi encerrado pela equipe de suporte. Consulte as atualizações do pedido.';
  ELSE
    v_descricao := 'A equipe de suporte começou a analisar o chamado do pedido.';
  END IF;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT DISTINCT destinatario.user_id,
         v_pedido_id,
         'pedido',
         CASE WHEN p_status = 'resolvido' THEN 'Chamado atualizado' ELSE 'Chamado em análise' END,
         v_descricao
  FROM (VALUES (v_cliente_id), (v_profissional_user_id)) AS destinatario(user_id)
  WHERE destinatario.user_id IS NOT NULL
  ON CONFLICT (usuario_id, pedido_id, tipo) WHERE tipo = 'pedido'
  DO UPDATE SET
    titulo = EXCLUDED.titulo,
    descricao = EXCLUDED.descricao,
    lida = FALSE,
    created_at = pg_catalog.now();
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_pedido_cliente(p_pedido_id pg_catalog.uuid)
RETURNS pg_catalog.boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id pg_catalog.uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT pedido.id INTO v_pedido_id
  FROM public.pedidos pedido
  WHERE pedido.id = p_pedido_id
    AND pedido.cliente_id = auth.uid()
    AND pedido.status IN ('aberto', 'em_orcamento')
    AND NOT EXISTS (
      SELECT 1 FROM public.servicos servico WHERE servico.pedido_id = pedido.id
    )
  FOR UPDATE;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Este pedido não pode ser cancelado. Atualize a tela e confira o status.';
  END IF;

  UPDATE public.pedidos SET status = 'cancelado' WHERE id = v_pedido_id;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT DISTINCT profissional.user_id,
         v_pedido_id,
         'pedido',
         'Pedido cancelado',
         'O cliente encerrou este pedido. Não envie novas propostas.'
  FROM public.orcamentos orcamento
  JOIN public.profissionais profissional
    ON profissional.id = orcamento.profissional_id
  WHERE orcamento.pedido_id = v_pedido_id
    AND orcamento.status = 'pendente'
    AND profissional.user_id IS NOT NULL
    AND profissional.user_id <> auth.uid()
  ON CONFLICT (usuario_id, pedido_id, tipo) WHERE tipo = 'pedido'
  DO UPDATE SET
    titulo = EXCLUDED.titulo,
    descricao = EXCLUDED.descricao,
    lida = FALSE,
    created_at = pg_catalog.now();

  UPDATE public.orcamentos
  SET status = 'recusado'
  WHERE pedido_id = v_pedido_id
    AND status = 'pendente';

  RETURN TRUE;
END;
$$;

-- Deduplica apenas propostas materialmente idênticas. Se valores/status forem
-- diferentes, interrompe sem apagar nada para exigir uma decisão manual.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.orcamentos
    WHERE pedido_id IS NULL OR profissional_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Há propostas sem pedido ou profissional; resolva-as antes de aplicar a unicidade';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.orcamentos orcamento
    GROUP BY orcamento.pedido_id, orcamento.profissional_id
    HAVING pg_catalog.count(*) > 1
       AND pg_catalog.count(DISTINCT ROW(
         orcamento.status,
         orcamento.valor,
         orcamento.valor_hora,
         orcamento.horas_estimadas,
         orcamento.custo_materiais,
         orcamento.custo_deslocamento,
         orcamento.prazo,
         orcamento.descricao,
         orcamento.data_agendamento_proposto,
         orcamento.validade_em
       )) > 1
  ) THEN
    RAISE EXCEPTION 'Há propostas duplicadas com dados diferentes; resolva-as manualmente antes de aplicar';
  END IF;
END;
$$;

ALTER TABLE public.orcamentos
  ALTER COLUMN pedido_id SET NOT NULL,
  ALTER COLUMN profissional_id SET NOT NULL;

WITH classificadas AS (
  SELECT id,
         pg_catalog.first_value(id) OVER (
           PARTITION BY pedido_id, profissional_id
           ORDER BY created_at ASC NULLS FIRST, id ASC
         ) AS id_mantido,
         pg_catalog.row_number() OVER (
           PARTITION BY pedido_id, profissional_id
           ORDER BY created_at ASC NULLS FIRST, id ASC
         ) AS posicao
  FROM public.orcamentos
)
UPDATE public.servicos servico
SET orcamento_id = classificadas.id_mantido
FROM classificadas
WHERE classificadas.posicao > 1
  AND servico.orcamento_id = classificadas.id;

WITH classificadas AS (
  SELECT id,
         pg_catalog.row_number() OVER (
           PARTITION BY pedido_id, profissional_id
           ORDER BY created_at ASC NULLS FIRST, id ASC
         ) AS posicao
  FROM public.orcamentos
)
DELETE FROM public.orcamentos orcamento
USING classificadas
WHERE classificadas.id = orcamento.id
  AND classificadas.posicao > 1;

CREATE UNIQUE INDEX IF NOT EXISTS orcamentos_pedido_profissional_unique
  ON public.orcamentos (pedido_id, profissional_id);

-- O total é calculado no banco antes que a policy WITH CHECK seja avaliada.
CREATE OR REPLACE FUNCTION public.calcular_valor_orcamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.valor_hora IS NULL OR NEW.valor_hora NOT BETWEEN 0.01 AND 10000 THEN
    RAISE EXCEPTION 'Valor por hora inválido';
  END IF;
  IF NEW.horas_estimadas IS NULL OR NEW.horas_estimadas NOT BETWEEN 0.25 AND 500 THEN
    RAISE EXCEPTION 'Estimativa de horas inválida';
  END IF;
  IF NEW.custo_materiais IS NULL OR NEW.custo_materiais NOT BETWEEN 0 AND 1000000 THEN
    RAISE EXCEPTION 'Custo de materiais inválido';
  END IF;
  IF NEW.custo_deslocamento IS NULL OR NEW.custo_deslocamento NOT BETWEEN 0 AND 100000 THEN
    RAISE EXCEPTION 'Custo de deslocamento inválido';
  END IF;

  NEW.valor := pg_catalog.round(
    NEW.valor_hora * NEW.horas_estimadas
      + NEW.custo_materiais
      + NEW.custo_deslocamento,
    2
  );
  IF NEW.valor NOT BETWEEN 0.01 AND 1000000 THEN
    RAISE EXCEPTION 'Valor total da proposta inválido';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.calcular_valor_orcamento()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orcamentos_calcular_valor_before_insert ON public.orcamentos;
CREATE TRIGGER orcamentos_calcular_valor_before_insert
  BEFORE INSERT ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.calcular_valor_orcamento();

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
    AND CHAR_LENGTH(BTRIM(prazo)) BETWEEN 1 AND 120
    AND CHAR_LENGTH(BTRIM(descricao)) BETWEEN 10 AND 2000
    AND EXISTS (
      SELECT 1
      FROM public.profissionais profissional
      JOIN public.pedidos pedido ON pedido.id = orcamentos.pedido_id
      JOIN public.categorias_servico categoria ON categoria.slug = pedido.categoria
      WHERE profissional.id = orcamentos.profissional_id
        AND profissional.user_id = (SELECT auth.uid())
        AND profissional.disponivel = TRUE
        AND pedido.status = 'aberto'
        AND categoria.ativo = TRUE
        AND (
          pedido.profissional_preferido_id IS NULL
          OR pedido.profissional_preferido_id = profissional.id
        )
        AND public.pode_ver_pedido(pedido.id)
    )
  );

-- Os limites refletem os tipos realmente enviados pelo app.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'obrafacil-pedidos',
  'obrafacil-pedidos',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'obrafacil-chat',
  'obrafacil-chat',
  FALSE,
  6291456,
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS obrafacil_pedido_fotos_insert ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'obrafacil-pedidos'
    AND SPLIT_PART(name, '/', 2) = (SELECT auth.uid())::TEXT
    AND CASE
      WHEN SPLIT_PART(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN EXISTS (
        SELECT 1 FROM public.pedidos pedido
        WHERE pedido.id = SPLIT_PART(name, '/', 1)::UUID
          AND pedido.cliente_id = (SELECT auth.uid())
          AND pedido.status = 'aberto'
      )
      ELSE FALSE
    END
  );

DROP POLICY IF EXISTS obrafacil_pedido_fotos_delete ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'obrafacil-pedidos'
    AND SPLIT_PART(name, '/', 2) = (SELECT auth.uid())::TEXT
    AND CASE
      WHEN SPLIT_PART(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN EXISTS (
        SELECT 1 FROM public.pedidos pedido
        WHERE pedido.id = SPLIT_PART(name, '/', 1)::UUID
          AND pedido.cliente_id = (SELECT auth.uid())
          AND pedido.status = 'aberto'
      )
      ELSE FALSE
    END
  );

-- sendMessage remove o upload se a gravação da mensagem falhar; limita a
-- limpeza a anexos do remetente ainda não ligados a uma mensagem.
DROP POLICY IF EXISTS obrafacil_chat_anexos_delete ON storage.objects;
CREATE POLICY obrafacil_chat_anexos_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'obrafacil-chat'
    AND SPLIT_PART(name, '/', 3) = (SELECT auth.uid())::TEXT
    AND CASE
      WHEN SPLIT_PART(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND SPLIT_PART(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN public.pode_acessar_conversa(
             SPLIT_PART(name, '/', 1)::UUID,
             SPLIT_PART(name, '/', 2)::UUID
           )
           AND NOT EXISTS (
             SELECT 1 FROM public.mensagens mensagem
             WHERE mensagem.anexo_path = storage.objects.name
           )
      ELSE FALSE
    END
  );

-- O cliente do app assina servicos sem selecionar colunas; Postgres Changes
-- envia a linha completa por padrão, inclusive o PIN. O app já consulta esse
-- serviço periodicamente, então removemos só servicos da publicação para
-- impedir a exposição do PIN até o cliente limitar explicitamente as colunas.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'servicos'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.servicos';
  END IF;
END;
$$;

-- Zera privilégios de tabela e de coluna, inclusive concessões antigas.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

-- Catálogo ativo: único acesso público direto a tabelas é SELECT destas linhas.
GRANT SELECT (slug, nome, grupo, descricao, ativo, ordem)
  ON TABLE public.categorias_servico TO anon, authenticated;
GRANT SELECT ON TABLE public.avaliacoes_publicas TO anon, authenticated;

-- Perfis: telefone continua gravável pelo dono, mas só sai pela RPC perfil_atual.
GRANT SELECT (id, tipo, nome, estado, cidade, created_at)
  ON TABLE public.profiles TO authenticated;
GRANT INSERT (id, tipo, nome, telefone, estado, cidade)
  ON TABLE public.profiles TO authenticated;
GRANT UPDATE (nome, telefone, estado, cidade)
  ON TABLE public.profiles TO authenticated;

-- Catálogo profissional e categorias/áreas usadas nas consultas relacionais.
GRANT SELECT (id, user_id, categoria, descricao, avaliacao, total_servicos, disponivel, created_at)
  ON TABLE public.profissionais TO authenticated;
GRANT UPDATE (disponivel)
  ON TABLE public.profissionais TO authenticated;
GRANT SELECT (profissional_id, categoria_slug, created_at)
  ON TABLE public.profissional_categorias TO authenticated;
GRANT SELECT (profissional_id, estado, cidade, created_at)
  ON TABLE public.profissional_areas_atendimento TO authenticated;

-- Pedidos expõem apenas bairro/região; o endereço completo fica na tabela privada.
GRANT SELECT (
  id, cliente_id, profissional_preferido_id, categoria, descricao,
  estado, cidade, bairro_regiao, urgencia, modo_atendimento, status, created_at
) ON TABLE public.pedidos TO authenticated;
GRANT INSERT (
  cliente_id, profissional_preferido_id, categoria, descricao,
  estado, cidade, bairro_regiao, urgencia, modo_atendimento
) ON TABLE public.pedidos TO authenticated;

GRANT SELECT (
  id, pedido_id, profissional_id, valor, valor_hora, horas_estimadas,
  custo_materiais, custo_deslocamento, prazo, descricao,
  data_agendamento_proposto, validade_em, status, created_at
) ON TABLE public.orcamentos TO authenticated;
GRANT INSERT (
  pedido_id, profissional_id, valor, valor_hora, horas_estimadas,
  custo_materiais, custo_deslocamento, prazo, descricao,
  data_agendamento_proposto
) ON TABLE public.orcamentos TO authenticated;

-- Nenhuma coluna do PIN, expiração ou tentativas recebe SELECT direto.
GRANT SELECT (
  id, pedido_id, orcamento_id, valor_retido, status,
  data_agendamento, data_conclusao, created_at
) ON TABLE public.servicos TO authenticated;

GRANT SELECT (
  id, pedido_id, profissional_id, remetente_id, conteudo,
  anexo_path, anexo_nome, anexo_mime, created_at
) ON TABLE public.mensagens TO authenticated;
GRANT INSERT (
  pedido_id, profissional_id, remetente_id, conteudo,
  anexo_path, anexo_nome, anexo_mime
) ON TABLE public.mensagens TO authenticated;

GRANT SELECT (id, usuario_id, pedido_id, tipo, titulo, descricao, lida, created_at)
  ON TABLE public.notificacoes TO authenticated;
GRANT UPDATE (lida) ON TABLE public.notificacoes TO authenticated;

-- Base de avaliações: clientes leem somente os próprios dados para checar se
-- já avaliaram o serviço. O catálogo público usa a view sem IDs de cliente/serviço.
GRANT SELECT (id, servico_id, nota, comentario, created_at)
  ON TABLE public.avaliacoes TO authenticated;

GRANT SELECT (
  id, pedido_id, solicitante_id, assunto, detalhes,
  status, created_at, resolvido_at, cancelado_at
) ON TABLE public.chamados_suporte TO authenticated;

GRANT SELECT (cliente_id, profissional_id, created_at)
  ON TABLE public.profissionais_favoritos TO authenticated;
GRANT INSERT (cliente_id, profissional_id)
  ON TABLE public.profissionais_favoritos TO authenticated;
GRANT DELETE ON TABLE public.profissionais_favoritos TO authenticated;

GRANT SELECT (pedido_id, endereco_completo)
  ON TABLE public.pedido_enderecos TO authenticated;
GRANT INSERT (pedido_id, endereco_completo)
  ON TABLE public.pedido_enderecos TO authenticated;
GRANT UPDATE (endereco_completo)
  ON TABLE public.pedido_enderecos TO authenticated;

-- Sem grants diretos para denuncias ou obrafacil_admins: as RPCs validadas
-- fazem as operações administrativas e de denúncia.

COMMIT;

-- Endurece o PIN de conclusão: expiração, tentativas persistentes e renovação.
-- Aplicar depois de supabase-schema.sql e das migrações do marketplace.
BEGIN;

ALTER TABLE public.servicos
  ADD COLUMN IF NOT EXISTS codigo_confirmacao_expira_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirmacao_bloqueado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirmacao_renovacoes SMALLINT NOT NULL DEFAULT 0;

-- Serviços antigos que já chegaram ao limite também ficam bloqueados.
UPDATE public.servicos
SET confirmacao_bloqueado_em = COALESCE(
  confirmacao_bloqueado_em,
  pg_catalog.clock_timestamp()
)
WHERE confirmacao_tentativas >= 5;

-- O PIN não é legível diretamente pela API; somente as colunas da lista
-- original permanecem disponíveis para participantes com policy de SELECT.
REVOKE SELECT ON TABLE public.servicos FROM PUBLIC, anon, authenticated;
REVOKE SELECT (
  codigo_confirmacao,
  codigo_confirmacao_expira_em,
  confirmacao_tentativas,
  confirmacao_bloqueado_em,
  confirmacao_renovacoes
)
  ON TABLE public.servicos FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, pedido_id, orcamento_id, valor_retido, status,
  data_agendamento, data_conclusao, created_at
) ON TABLE public.servicos TO authenticated;

-- Amostragem uniforme de um inteiro de 32 bits com rejeição do excedente.
CREATE OR REPLACE FUNCTION public.obrafacil_pin_aleatorio()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bytes BYTEA;
  v_numero BIGINT;
BEGIN
  LOOP
    v_bytes := pg_catalog.decode(
      pg_catalog.substr(
        pg_catalog.replace(pg_catalog.gen_random_uuid()::TEXT, '-', ''),
        1,
        8
      ),
      'hex'
    );
    v_numero := pg_catalog.get_byte(v_bytes, 0)::BIGINT * 16777216
      + pg_catalog.get_byte(v_bytes, 1)::BIGINT * 65536
      + pg_catalog.get_byte(v_bytes, 2)::BIGINT * 256
      + pg_catalog.get_byte(v_bytes, 3)::BIGINT;
    EXIT WHEN v_numero < 4294960000;
  END LOOP;

  RETURN pg_catalog.lpad((v_numero % 10000)::TEXT, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.obrafacil_pin_aleatorio()
  FROM PUBLIC, anon, authenticated, service_role;

-- Aceitação e criação do serviço são atômicas. A validade usa a data
-- proposta aceita + 7 dias; sem data proposta, usa o instante do aceite + 30 dias.
CREATE OR REPLACE FUNCTION public.aceitar_orcamento(p_orcamento_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id UUID;
  v_servico_id UUID;
  v_data_agendamento_proposto TIMESTAMPTZ;
  v_data_agendamento TIMESTAMPTZ;
  v_aceite_em TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_codigo_expira_em TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT orcamento.pedido_id, orcamento.data_agendamento_proposto
    INTO v_pedido_id, v_data_agendamento_proposto
  FROM public.orcamentos orcamento
  JOIN public.pedidos pedido ON pedido.id = orcamento.pedido_id
  WHERE orcamento.id = p_orcamento_id
    AND pedido.cliente_id = auth.uid()
    AND pedido.status IN ('aberto', 'em_orcamento')
    AND orcamento.status = 'pendente'
    AND (orcamento.validade_em IS NULL OR orcamento.validade_em > v_aceite_em)
    AND (
      orcamento.data_agendamento_proposto IS NULL
      OR orcamento.data_agendamento_proposto > v_aceite_em
    )
  FOR UPDATE OF orcamento, pedido;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Orçamento indisponível ou expirado para este cliente';
  END IF;

  UPDATE public.orcamentos
  SET status = CASE
    WHEN id = p_orcamento_id THEN 'aceito'
    ELSE 'recusado'
  END
  WHERE pedido_id = v_pedido_id
    AND status = 'pendente';

  UPDATE public.pedidos
  SET status = 'agendado'
  WHERE id = v_pedido_id;

  v_data_agendamento := COALESCE(
    v_data_agendamento_proposto,
    v_aceite_em
  );
  v_codigo_expira_em := CASE
    WHEN v_data_agendamento_proposto IS NOT NULL
      THEN v_data_agendamento_proposto + INTERVAL '7 days'
    ELSE v_aceite_em + INTERVAL '30 days'
  END;

  INSERT INTO public.servicos (
    pedido_id,
    orcamento_id,
    status,
    data_agendamento,
    codigo_confirmacao,
    codigo_confirmacao_expira_em,
    confirmacao_tentativas,
    confirmacao_bloqueado_em,
    confirmacao_renovacoes
  )
  VALUES (
    v_pedido_id,
    p_orcamento_id,
    'agendado',
    v_data_agendamento,
    public.obrafacil_pin_aleatorio(),
    v_codigo_expira_em,
    0,
    NULL,
    0
  )
  RETURNING id INTO v_servico_id;

  RETURN v_servico_id;
END;
$$;

-- O retorno passa a JSONB para distinguir PIN válido, bloqueio e expiração.
-- A chave pin só é incluída no sucesso para o cliente dono do pedido.
DROP FUNCTION IF EXISTS public.codigo_confirmacao_cliente(UUID);
CREATE FUNCTION public.codigo_confirmacao_cliente(p_servico_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codigo TEXT;
  v_expira_em TIMESTAMPTZ;
  v_bloqueado_em TIMESTAMPTZ;
  v_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT servico.codigo_confirmacao,
         servico.codigo_confirmacao_expira_em,
         servico.confirmacao_bloqueado_em,
         servico.status
    INTO v_codigo, v_expira_em, v_bloqueado_em, v_status
  FROM public.servicos servico
  JOIN public.pedidos pedido ON pedido.id = servico.pedido_id
  WHERE servico.id = p_servico_id
    AND pedido.cliente_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este cliente';
  END IF;

  IF v_status NOT IN ('agendado', 'em_execucao', 'aguardando_confirmacao') THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'servico_indisponivel'
    );
  END IF;

  IF v_bloqueado_em IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'bloqueado'
    );
  END IF;

  IF v_expira_em IS NULL OR v_expira_em <= pg_catalog.clock_timestamp() THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'expirado'
    );
  END IF;

  IF v_codigo IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'pin_indisponivel'
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ok', TRUE,
    'pin', v_codigo,
    'expira_em', v_expira_em
  );
END;
$$;

-- Endurece as transições que fazem parte do fluxo de PIN e só permite que
-- o profissional do orçamento aceito altere o estado do serviço.
CREATE OR REPLACE FUNCTION public.iniciar_servico(p_servico_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT servico.pedido_id
    INTO v_pedido_id
  FROM public.servicos servico
  JOIN public.orcamentos orcamento
    ON orcamento.id = servico.orcamento_id
  JOIN public.profissionais profissional
    ON profissional.id = orcamento.profissional_id
  JOIN public.pedidos pedido
    ON pedido.id = servico.pedido_id
  WHERE servico.id = p_servico_id
    AND servico.status = 'agendado'
    AND orcamento.status = 'aceito'
    AND profissional.user_id = auth.uid()
    AND pedido.status = 'agendado'
  FOR UPDATE OF servico, pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;

  UPDATE public.servicos
  SET status = 'em_execucao'
  WHERE id = p_servico_id;

  UPDATE public.pedidos
  SET status = 'em_execucao'
  WHERE id = v_pedido_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.solicitar_confirmacao_servico(p_servico_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT servico.pedido_id
    INTO v_pedido_id
  FROM public.servicos servico
  JOIN public.orcamentos orcamento
    ON orcamento.id = servico.orcamento_id
  JOIN public.profissionais profissional
    ON profissional.id = orcamento.profissional_id
  JOIN public.pedidos pedido
    ON pedido.id = servico.pedido_id
  WHERE servico.id = p_servico_id
    AND servico.status = 'em_execucao'
    AND orcamento.status = 'aceito'
    AND profissional.user_id = auth.uid()
    AND pedido.status = 'em_execucao'
  FOR UPDATE OF servico, pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;

  UPDATE public.servicos
  SET status = 'aguardando_confirmacao'
  WHERE id = p_servico_id;
END;
$$;

-- O retorno de confirmação não lança exceção para PIN incorreto: a transação
-- termina normalmente, preservando o contador e o bloqueio no quinto erro.
DROP FUNCTION IF EXISTS public.confirmar_conclusao_servico(UUID, TEXT);
CREATE FUNCTION public.confirmar_conclusao_servico(
  p_servico_id UUID,
  p_codigo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedido_id UUID;
  v_codigo_correto TEXT;
  v_expira_em TIMESTAMPTZ;
  v_bloqueado_em TIMESTAMPTZ;
  v_tentativas SMALLINT;
  v_tentativas_atuais SMALLINT;
  v_bloqueado_atual TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT servico.pedido_id,
         servico.codigo_confirmacao,
         servico.codigo_confirmacao_expira_em,
         servico.confirmacao_bloqueado_em,
         servico.confirmacao_tentativas
    INTO v_pedido_id, v_codigo_correto, v_expira_em,
         v_bloqueado_em, v_tentativas
  FROM public.servicos servico
  JOIN public.orcamentos orcamento
    ON orcamento.id = servico.orcamento_id
  JOIN public.profissionais profissional
    ON profissional.id = orcamento.profissional_id
  JOIN public.pedidos pedido
    ON pedido.id = servico.pedido_id
  WHERE servico.id = p_servico_id
    AND servico.status = 'aguardando_confirmacao'
    AND orcamento.status = 'aceito'
    AND pedido.status = 'em_execucao'
    AND profissional.user_id = auth.uid()
  FOR UPDATE OF servico, pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;

  IF v_bloqueado_em IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'bloqueado'
    );
  END IF;

  -- Converte bloqueios legados (cinco tentativas já gravadas) para o novo campo.
  IF v_tentativas >= 5 THEN
    UPDATE public.servicos
    SET confirmacao_bloqueado_em = COALESCE(
      confirmacao_bloqueado_em,
      pg_catalog.clock_timestamp()
    )
    WHERE id = p_servico_id
    RETURNING confirmacao_bloqueado_em INTO v_bloqueado_atual;

    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'bloqueado'
    );
  END IF;

  IF v_expira_em IS NULL OR v_expira_em <= pg_catalog.clock_timestamp() THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'expirado'
    );
  END IF;

  IF p_codigo IS NULL OR v_codigo_correto IS DISTINCT FROM p_codigo THEN
    UPDATE public.servicos
    SET confirmacao_tentativas = confirmacao_tentativas + 1,
        confirmacao_bloqueado_em = CASE
          WHEN confirmacao_tentativas + 1 >= 5
            THEN pg_catalog.clock_timestamp()
          ELSE confirmacao_bloqueado_em
        END
    WHERE id = p_servico_id
    RETURNING confirmacao_tentativas, confirmacao_bloqueado_em
      INTO v_tentativas_atuais, v_bloqueado_atual;

    IF v_bloqueado_atual IS NOT NULL THEN
      RETURN pg_catalog.jsonb_build_object(
        'ok', FALSE,
        'motivo', 'bloqueado',
        'tentativas_restantes', 0
      );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'pin_invalido',
      'tentativas_restantes', 5 - v_tentativas_atuais
    );
  END IF;

  UPDATE public.servicos
  SET status = 'concluido',
      data_conclusao = pg_catalog.clock_timestamp()
  WHERE id = p_servico_id;

  UPDATE public.pedidos
  SET status = 'concluido'
  WHERE id = v_pedido_id;

  RETURN pg_catalog.jsonb_build_object('ok', TRUE, 'motivo', 'concluido');
END;
$$;

CREATE OR REPLACE FUNCTION public.renovar_pin_servico(p_servico_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status_pedido TEXT;
  v_status_servico TEXT;
  v_renovacoes SMALLINT;
  v_nova_expiracao TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT pedido.status, servico.status, servico.confirmacao_renovacoes
    INTO v_status_pedido, v_status_servico, v_renovacoes
  FROM public.servicos servico
  JOIN public.pedidos pedido ON pedido.id = servico.pedido_id
  JOIN public.orcamentos orcamento ON orcamento.id = servico.orcamento_id
  WHERE servico.id = p_servico_id
    AND pedido.cliente_id = auth.uid()
    AND orcamento.status = 'aceito'
  FOR UPDATE OF servico, pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este cliente';
  END IF;

  IF v_status_pedido NOT IN ('agendado', 'em_execucao')
     OR v_status_servico NOT IN (
       'agendado', 'em_execucao', 'aguardando_confirmacao'
     ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'pedido_nao_renovavel'
    );
  END IF;

  IF v_renovacoes >= 3 THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', FALSE,
      'motivo', 'limite_renovacoes'
    );
  END IF;

  -- Cada renovação inicia uma nova janela de 30 dias.
  v_nova_expiracao := pg_catalog.clock_timestamp() + INTERVAL '30 days';

  UPDATE public.servicos
  SET codigo_confirmacao = public.obrafacil_pin_aleatorio(),
      codigo_confirmacao_expira_em = v_nova_expiracao,
      confirmacao_tentativas = 0,
      confirmacao_bloqueado_em = NULL,
      confirmacao_renovacoes = confirmacao_renovacoes + 1
  WHERE id = p_servico_id
  RETURNING confirmacao_renovacoes INTO v_renovacoes;

  RETURN pg_catalog.jsonb_build_object(
    'ok', TRUE,
    'expira_em', v_nova_expiracao,
    'renovacoes', v_renovacoes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.aceitar_orcamento(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.aceitar_orcamento(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.codigo_confirmacao_cliente(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.codigo_confirmacao_cliente(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.confirmar_conclusao_servico(UUID, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirmar_conclusao_servico(UUID, TEXT)
  TO authenticated;

REVOKE ALL ON FUNCTION public.renovar_pin_servico(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.renovar_pin_servico(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.iniciar_servico(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.iniciar_servico(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.solicitar_confirmacao_servico(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.solicitar_confirmacao_servico(UUID)
  TO authenticated;

COMMIT;

-- Migração incremental do módulo de suporte/disputas do ObraFácil.
-- Execute no SQL Editor do projeto Supabase após o schema principal.

BEGIN;

CREATE TABLE IF NOT EXISTS public.chamados_suporte (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  solicitante_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assunto TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(assunto)) BETWEEN 3 AND 120),
  detalhes TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(detalhes)) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_analise', 'resolvido', 'cancelado')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  resolvido_at TIMESTAMP WITH TIME ZONE,
  cancelado_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE public.chamados_suporte ADD COLUMN IF NOT EXISTS cancelado_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.chamados_suporte DROP CONSTRAINT IF EXISTS chamados_suporte_status_check;
ALTER TABLE public.chamados_suporte
  ADD CONSTRAINT chamados_suporte_status_check
  CHECK (status IN ('aberto', 'em_analise', 'resolvido', 'cancelado'));

ALTER TABLE public.chamados_suporte ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chamados_suporte_leitura_participantes ON public.chamados_suporte;
CREATE POLICY chamados_suporte_leitura_participantes
  ON public.chamados_suporte FOR SELECT TO authenticated
  USING (public.pode_acessar_pedido(pedido_id));

CREATE INDEX IF NOT EXISTS chamados_suporte_pedido_created_idx
  ON public.chamados_suporte (pedido_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS chamados_suporte_um_aberto_por_pedido_idx
  ON public.chamados_suporte (pedido_id)
  WHERE status IN ('aberto', 'em_analise');

REVOKE ALL ON TABLE public.chamados_suporte FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.chamados_suporte TO authenticated;

CREATE OR REPLACE FUNCTION public.abrir_chamado_suporte(
  p_pedido_id UUID,
  p_assunto TEXT,
  p_detalhes TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente_id UUID;
  v_profissional_user_id UUID;
  v_chamado_id UUID;
  v_existente UUID;
  v_destinatario UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;
  IF p_assunto IS NULL OR CHAR_LENGTH(BTRIM(p_assunto)) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Informe um assunto entre 3 e 120 caracteres';
  END IF;
  IF p_detalhes IS NULL OR CHAR_LENGTH(BTRIM(p_detalhes)) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'Descreva o problema em 10 a 2.000 caracteres';
  END IF;

  SELECT p.cliente_id, pro.user_id
    INTO v_cliente_id, v_profissional_user_id
  FROM public.pedidos p
  JOIN public.servicos s ON s.pedido_id = p.id
  JOIN public.orcamentos o ON o.id = s.orcamento_id
  JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE p.id = p_pedido_id
    AND p.status IN ('agendado', 'em_execucao', 'disputa')
    AND s.status IN ('agendado', 'em_execucao', 'aguardando_confirmacao')
    AND (p.cliente_id = auth.uid() OR pro.user_id = auth.uid())
  FOR UPDATE OF p;

  IF v_cliente_id IS NULL OR v_profissional_user_id IS NULL THEN
    RAISE EXCEPTION 'Só participantes podem abrir chamados para pedidos em andamento';
  END IF;

  SELECT c.id INTO v_existente
  FROM public.chamados_suporte c
  WHERE c.pedido_id = p_pedido_id
    AND c.status IN ('aberto', 'em_analise')
  LIMIT 1;
  IF v_existente IS NOT NULL THEN
    RETURN v_existente;
  END IF;

  INSERT INTO public.chamados_suporte (pedido_id, solicitante_id, assunto, detalhes)
  VALUES (p_pedido_id, auth.uid(), BTRIM(p_assunto), BTRIM(p_detalhes))
  RETURNING id INTO v_chamado_id;

  UPDATE public.pedidos SET status = 'disputa' WHERE id = p_pedido_id;

  v_destinatario := CASE
    WHEN auth.uid() = v_cliente_id THEN v_profissional_user_id
    ELSE v_cliente_id
  END;
  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (v_destinatario, p_pedido_id, 'pedido', 'Chamado de suporte aberto', 'Um participante abriu um chamado para este pedido. Confira a conversa e as atualizações.')
  ON CONFLICT DO NOTHING;

  RETURN v_chamado_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_chamado_suporte(p_chamado_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido_id UUID;
  v_solicitante_id UUID;
  v_chamado_status TEXT;
  v_cliente_id UUID;
  v_profissional_user_id UUID;
  v_service_status TEXT;
  v_destinatario UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT c.pedido_id INTO v_pedido_id
  FROM public.chamados_suporte c
  WHERE c.id = p_chamado_id;
  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Chamado não encontrado';
  END IF;

  SELECT p.cliente_id, pro.user_id, s.status
    INTO v_cliente_id, v_profissional_user_id, v_service_status
  FROM public.pedidos p
  JOIN public.servicos s ON s.pedido_id = p.id
  JOIN public.orcamentos o ON o.id = s.orcamento_id
  JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE p.id = v_pedido_id
  FOR UPDATE OF p;

  SELECT c.solicitante_id, c.status
    INTO v_solicitante_id, v_chamado_status
  FROM public.chamados_suporte c
  WHERE c.id = p_chamado_id
  FOR UPDATE OF c;

  IF v_solicitante_id IS NULL OR auth.uid() <> v_solicitante_id THEN
    RAISE EXCEPTION 'Somente quem abriu o chamado pode cancelá-lo';
  END IF;
  IF v_chamado_status NOT IN ('aberto', 'em_analise') THEN
    RAISE EXCEPTION 'Este chamado não pode mais ser cancelado';
  END IF;

  UPDATE public.chamados_suporte
  SET status = 'cancelado', cancelado_at = NOW()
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
    VALUES (v_destinatario, v_pedido_id, 'pedido', 'Chamado cancelado', 'Quem abriu o chamado cancelou a solicitação. Confira o status atualizado do serviço.')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.abrir_chamado_suporte(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_chamado_suporte(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.cancelar_chamado_suporte(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_chamado_suporte(UUID) TO authenticated;

-- Adiciona a tabela ao Realtime, quando a publicação padrão estiver disponível.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'chamados_suporte'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chamados_suporte';
  END IF;
END;
$$;

COMMIT;

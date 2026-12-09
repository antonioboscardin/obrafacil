-- Acesso administrativo protegido + ferramentas de operação do ObraFácil.
-- Execute depois de supabase-schema.sql e supabase-categorias-migration.sql.
-- O acesso fica fechado até que o proprietário adicione manualmente um usuário
-- à tabela obrafacil_admins usando o SQL Editor (instruções no README).

BEGIN;

CREATE TABLE IF NOT EXISTS public.obrafacil_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.obrafacil_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.obrafacil_admins FROM PUBLIC, anon, authenticated;

ALTER TABLE public.chamados_suporte
  ADD COLUMN IF NOT EXISTS observacao_admin TEXT;
ALTER TABLE public.chamados_suporte
  DROP CONSTRAINT IF EXISTS chamados_suporte_observacao_admin_check;
ALTER TABLE public.chamados_suporte
  ADD CONSTRAINT chamados_suporte_observacao_admin_check
  CHECK (observacao_admin IS NULL OR CHAR_LENGTH(observacao_admin) <= 2000);

ALTER TABLE public.denuncias
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'aberta';
ALTER TABLE public.denuncias
  DROP CONSTRAINT IF EXISTS denuncias_status_admin_check;
ALTER TABLE public.denuncias
  ADD CONSTRAINT denuncias_status_admin_check
  CHECK (status IN ('aberta', 'em_analise', 'resolvida'));

CREATE INDEX IF NOT EXISTS chamados_suporte_status_created_idx
  ON public.chamados_suporte (status, created_at DESC);
CREATE INDEX IF NOT EXISTS denuncias_status_created_idx
  ON public.denuncias (status, created_at DESC);

CREATE OR REPLACE FUNCTION public.eh_admin_obrafacil()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.obrafacil_admins a WHERE a.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_listar_categorias()
RETURNS SETOF public.categorias_servico
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  RETURN QUERY SELECT c.* FROM public.categorias_servico c ORDER BY c.ordem, c.nome;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_salvar_categoria(
  p_slug TEXT,
  p_nome TEXT,
  p_grupo TEXT,
  p_descricao TEXT,
  p_ativo BOOLEAN,
  p_ordem INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9_]{2,60}$' THEN RAISE EXCEPTION 'Identificador inválido'; END IF;
  IF p_nome IS NULL OR CHAR_LENGTH(BTRIM(p_nome)) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Nome deve ter de 2 a 100 caracteres'; END IF;
  IF p_grupo IS NULL OR CHAR_LENGTH(BTRIM(p_grupo)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Grupo deve ter de 2 a 80 caracteres'; END IF;
  IF p_descricao IS NOT NULL AND CHAR_LENGTH(BTRIM(p_descricao)) > 500 THEN RAISE EXCEPTION 'Descrição deve ter até 500 caracteres'; END IF;
  IF p_ordem IS NULL OR p_ordem NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Ordem inválida'; END IF;

  INSERT INTO public.categorias_servico (slug, nome, grupo, descricao, ativo, ordem)
  VALUES (p_slug, BTRIM(p_nome), BTRIM(p_grupo), COALESCE(BTRIM(p_descricao), ''), COALESCE(p_ativo, TRUE), p_ordem)
  ON CONFLICT (slug) DO UPDATE SET
    nome = EXCLUDED.nome,
    grupo = EXCLUDED.grupo,
    descricao = EXCLUDED.descricao,
    ativo = EXCLUDED.ativo,
    ordem = EXCLUDED.ordem;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_listar_chamados()
RETURNS TABLE (
  id UUID,
  pedido_id UUID,
  solicitante_id UUID,
  solicitante_nome TEXT,
  assunto TEXT,
  detalhes TEXT,
  status TEXT,
  observacao_admin TEXT,
  created_at TIMESTAMPTZ,
  categoria TEXT,
  cidade TEXT,
  estado TEXT,
  cliente_nome TEXT,
  profissional_nome TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  RETURN QUERY
  SELECT c.id, c.pedido_id, c.solicitante_id, COALESCE(solicitante.nome, 'Usuário'),
    c.assunto, c.detalhes, c.status, c.observacao_admin, c.created_at,
    p.categoria, p.cidade, p.estado, COALESCE(cliente.nome, 'Cliente'),
    COALESCE(profissional.nome, 'Profissional')
  FROM public.chamados_suporte c
  JOIN public.pedidos p ON p.id = c.pedido_id
  LEFT JOIN public.profiles solicitante ON solicitante.id = c.solicitante_id
  LEFT JOIN public.profiles cliente ON cliente.id = p.cliente_id
  LEFT JOIN LATERAL (
    SELECT serv.orcamento_id
    FROM public.servicos serv
    WHERE serv.pedido_id = p.id
    ORDER BY serv.created_at DESC
    LIMIT 1
  ) servico_atual ON TRUE
  LEFT JOIN public.orcamentos o ON o.id = servico_atual.orcamento_id
  LEFT JOIN public.profissionais pro ON pro.id = o.profissional_id
  LEFT JOIN public.profiles profissional ON profissional.id = pro.user_id
  ORDER BY CASE c.status WHEN 'aberto' THEN 0 WHEN 'em_analise' THEN 1 ELSE 2 END, c.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_atualizar_chamado(
  p_chamado_id UUID,
  p_status TEXT,
  p_observacao TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido_id UUID;
  v_atual TEXT;
  v_servico_status TEXT;
  v_cliente_id UUID;
  v_profissional_user_id UUID;
  v_descricao TEXT;
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  IF p_status NOT IN ('em_analise', 'resolvido') THEN RAISE EXCEPTION 'Status administrativo inválido'; END IF;
  IF p_observacao IS NOT NULL AND CHAR_LENGTH(BTRIM(p_observacao)) > 2000 THEN RAISE EXCEPTION 'A observação deve ter até 2.000 caracteres'; END IF;

  SELECT c.pedido_id, c.status INTO v_pedido_id, v_atual
  FROM public.chamados_suporte c WHERE c.id = p_chamado_id FOR UPDATE;
  IF v_pedido_id IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado'; END IF;
  IF v_atual IN ('resolvido', 'cancelado') THEN RAISE EXCEPTION 'Este chamado já foi encerrado'; END IF;

  SELECT p.cliente_id, pro.user_id, servico_atual.status
    INTO v_cliente_id, v_profissional_user_id, v_servico_status
  FROM public.pedidos p
  LEFT JOIN LATERAL (
    SELECT serv.orcamento_id, serv.status
    FROM public.servicos serv
    WHERE serv.pedido_id = p.id
    ORDER BY serv.created_at DESC
    LIMIT 1
  ) servico_atual ON TRUE
  LEFT JOIN public.orcamentos o ON o.id = servico_atual.orcamento_id
  LEFT JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE p.id = v_pedido_id
  FOR UPDATE OF p;

  UPDATE public.chamados_suporte
  SET status = p_status,
      observacao_admin = NULLIF(BTRIM(p_observacao), ''),
      resolvido_at = CASE WHEN p_status = 'resolvido' THEN NOW() ELSE NULL END
  WHERE id = p_chamado_id;

  IF p_status = 'resolvido' THEN
    UPDATE public.pedidos
    SET status = CASE
      WHEN v_servico_status = 'concluido' THEN 'concluido'
      WHEN v_servico_status = 'em_execucao' OR v_servico_status = 'aguardando_confirmacao' THEN 'em_execucao'
      ELSE 'agendado'
    END
    WHERE id = v_pedido_id AND status = 'disputa';
    v_descricao := 'O chamado foi encerrado pela equipe de suporte. Consulte as atualizações do pedido.';
  ELSE
    v_descricao := 'A equipe de suporte começou a analisar o chamado do pedido.';
  END IF;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT destinatario.user_id, v_pedido_id, 'pedido',
    CASE WHEN p_status = 'resolvido' THEN 'Chamado atualizado' ELSE 'Chamado em análise' END,
    v_descricao
  FROM (VALUES (v_cliente_id), (v_profissional_user_id)) AS destinatario(user_id)
  WHERE destinatario.user_id IS NOT NULL
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_listar_denuncias()
RETURNS TABLE (
  id UUID,
  denunciante_id UUID,
  denunciante_nome TEXT,
  denunciado_id UUID,
  denunciado_nome TEXT,
  motivo TEXT,
  detalhes TEXT,
  status TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  RETURN QUERY
  SELECT d.id, d.denunciante_id, COALESCE(a.nome, 'Usuário'),
    d.denunciado_id, COALESCE(r.nome, 'Usuário'), d.motivo,
    d.detalhes, d.status, d.created_at
  FROM public.denuncias d
  LEFT JOIN public.profiles a ON a.id = d.denunciante_id
  LEFT JOIN public.profiles r ON r.id = d.denunciado_id
  ORDER BY CASE d.status WHEN 'aberta' THEN 0 WHEN 'em_analise' THEN 1 ELSE 2 END, d.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_atualizar_denuncia(p_denuncia_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.eh_admin_obrafacil() THEN RAISE EXCEPTION 'Acesso administrativo necessário'; END IF;
  IF p_status NOT IN ('em_analise', 'resolvida') THEN RAISE EXCEPTION 'Status administrativo inválido'; END IF;
  UPDATE public.denuncias SET status = p_status WHERE id = p_denuncia_id AND status <> 'resolvida';
  IF NOT FOUND THEN RAISE EXCEPTION 'Denúncia não encontrada ou já resolvida'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.eh_admin_obrafacil() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eh_admin_obrafacil() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_listar_categorias() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_listar_categorias() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_salvar_categoria(TEXT, TEXT, TEXT, TEXT, BOOLEAN, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_salvar_categoria(TEXT, TEXT, TEXT, TEXT, BOOLEAN, INT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_listar_chamados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_listar_chamados() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_atualizar_chamado(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_atualizar_chamado(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_listar_denuncias() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_listar_denuncias() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_atualizar_denuncia(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_atualizar_denuncia(UUID, TEXT) TO authenticated;

COMMIT;

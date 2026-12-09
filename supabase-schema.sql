-- Schema ObraFácil — rode no SQL Editor do Supabase
-- Tabelas + RLS habilitado (passos 4 e 5)

CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE,
  tipo TEXT CHECK (tipo IN ('cliente', 'profissional')),
  nome TEXT,
  telefone TEXT,
  estado TEXT,
  cidade TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS profissionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id),
  categoria TEXT CHECK (categoria IN ('encanador', 'eletricista', 'pedreiro')),
  descricao TEXT,
  avaliacao NUMERIC DEFAULT 5.0,
  total_servicos INT DEFAULT 0,
  disponivel BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID REFERENCES profiles(id),
  profissional_preferido_id UUID REFERENCES profissionais(id),
  categoria TEXT,
  descricao TEXT,
  estado TEXT,
  cidade TEXT,
  localizacao TEXT,
  urgencia TEXT CHECK (urgencia IN ('normal', 'urgente')),
  modo_atendimento TEXT NOT NULL DEFAULT 'comparar' CHECK (modo_atendimento IN ('rapido', 'comparar')),
  status TEXT DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_orcamento', 'agendado', 'em_execucao', 'concluido', 'cancelado', 'disputa')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orcamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID REFERENCES pedidos(id),
  profissional_id UUID REFERENCES profissionais(id),
  valor NUMERIC,
  valor_hora NUMERIC CHECK (valor_hora IS NULL OR valor_hora >= 0),
  horas_estimadas NUMERIC CHECK (horas_estimadas IS NULL OR horas_estimadas > 0),
  custo_materiais NUMERIC NOT NULL DEFAULT 0 CHECK (custo_materiais >= 0),
  custo_deslocamento NUMERIC NOT NULL DEFAULT 0 CHECK (custo_deslocamento >= 0),
  prazo TEXT,
  descricao TEXT,
  data_agendamento_proposto TIMESTAMP WITH TIME ZONE,
  validade_em TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '72 hours'),
  status TEXT DEFAULT 'pendente' CHECK (status IN ('pendente', 'aceito', 'recusado')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS servicos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID REFERENCES pedidos(id),
  orcamento_id UUID REFERENCES orcamentos(id),
  codigo_confirmacao TEXT,
  confirmacao_tentativas SMALLINT NOT NULL DEFAULT 0,
  valor_retido NUMERIC,
  status TEXT DEFAULT 'agendado',
  data_agendamento TIMESTAMP WITH TIME ZONE,
  data_conclusao TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mensagens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
  remetente_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  conteudo TEXT NOT NULL CHECK (CHAR_LENGTH(conteudo) BETWEEN 1 AND 2000),
  anexo_path TEXT,
  anexo_nome TEXT,
  anexo_mime TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notificacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES pedidos(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('pedido', 'orcamento', 'mensagem', 'servico')),
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  lida BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS avaliacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  servico_id UUID NOT NULL REFERENCES servicos(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
  nota INT NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario TEXT CHECK (comentario IS NULL OR CHAR_LENGTH(comentario) <= 2000),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT avaliacoes_servico_unique UNIQUE (servico_id)
);

CREATE TABLE IF NOT EXISTS denuncias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  denunciante_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  denunciado_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  motivo TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(motivo)) BETWEEN 3 AND 120),
  detalhes TEXT CHECK (detalhes IS NULL OR CHAR_LENGTH(detalhes) <= 2000),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT denuncias_nao_pode_denunciar_a_si CHECK (denunciante_id <> denunciado_id)
);

CREATE TABLE IF NOT EXISTS chamados_suporte (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  solicitante_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS profissionais_favoritos (
  cliente_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (cliente_id, profissional_id)
);

-- Passo 5: habilita RLS em todas as tabelas
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profissionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE orcamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE mensagens ENABLE ROW LEVEL SECURITY;
ALTER TABLE notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE avaliacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE denuncias ENABLE ROW LEVEL SECURITY;
ALTER TABLE chamados_suporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE profissionais_favoritos ENABLE ROW LEVEL SECURITY;

-- Migração aditiva para instalações que já tinham o schema local anterior.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS estado TEXT;
ALTER TABLE profiles ALTER COLUMN cidade DROP DEFAULT;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS estado TEXT;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cidade TEXT;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS profissional_preferido_id UUID REFERENCES profissionais(id);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS modo_atendimento TEXT NOT NULL DEFAULT 'comparar';
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_modo_atendimento_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_modo_atendimento_check CHECK (modo_atendimento IN ('rapido', 'comparar'));
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS valor_hora NUMERIC;
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS horas_estimadas NUMERIC;
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS custo_materiais NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS custo_deslocamento NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS data_agendamento_proposto TIMESTAMP WITH TIME ZONE;
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS validade_em TIMESTAMP WITH TIME ZONE;
ALTER TABLE orcamentos ALTER COLUMN validade_em SET DEFAULT (NOW() + INTERVAL '72 hours');
ALTER TABLE orcamentos DROP CONSTRAINT IF EXISTS orcamentos_valor_hora_check;
ALTER TABLE orcamentos DROP CONSTRAINT IF EXISTS orcamentos_horas_estimadas_check;
ALTER TABLE orcamentos DROP CONSTRAINT IF EXISTS orcamentos_custo_materiais_check;
ALTER TABLE orcamentos DROP CONSTRAINT IF EXISTS orcamentos_custo_deslocamento_check;
ALTER TABLE orcamentos
  ADD CONSTRAINT orcamentos_valor_hora_check CHECK (valor_hora IS NULL OR valor_hora >= 0),
  ADD CONSTRAINT orcamentos_horas_estimadas_check CHECK (horas_estimadas IS NULL OR horas_estimadas > 0),
  ADD CONSTRAINT orcamentos_custo_materiais_check CHECK (custo_materiais >= 0),
  ADD CONSTRAINT orcamentos_custo_deslocamento_check CHECK (custo_deslocamento >= 0);
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS anexo_path TEXT;
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS anexo_nome TEXT;
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS anexo_mime TEXT;
ALTER TABLE mensagens DROP CONSTRAINT IF EXISTS mensagens_conteudo_check;
ALTER TABLE mensagens ADD CONSTRAINT mensagens_conteudo_check CHECK (
  (CHAR_LENGTH(BTRIM(conteudo)) BETWEEN 1 AND 2000)
  OR (anexo_path IS NOT NULL AND CHAR_LENGTH(BTRIM(conteudo)) = 0)
);
UPDATE profiles SET estado = 'MT' WHERE estado IS NULL AND cidade IN ('Várzea Grande', 'Cuiabá');
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pedidos'
      AND column_name = 'localizacao'
  ) THEN
    UPDATE public.pedidos
    SET cidade = CASE
          WHEN localizacao ILIKE '%Cuiabá%' THEN 'Cuiabá'
          ELSE 'Várzea Grande'
        END,
        estado = 'MT'
    WHERE estado IS NULL
      AND cidade IS NULL
      AND (localizacao ILIKE '%Várzea Grande%' OR localizacao ILIKE '%Cuiabá%');
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS pedidos_estado_cidade_status_created_idx
  ON pedidos (estado, cidade, status, created_at DESC);
CREATE INDEX IF NOT EXISTS profissionais_favoritos_profissional_idx
  ON profissionais_favoritos (profissional_id, cliente_id);

CREATE UNIQUE INDEX IF NOT EXISTS orcamentos_pedido_profissional_unique
  ON orcamentos (pedido_id, profissional_id);

ALTER TABLE servicos
  ADD COLUMN IF NOT EXISTS confirmacao_tentativas SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE mensagens
  ADD COLUMN IF NOT EXISTS profissional_id UUID REFERENCES profissionais(id) ON DELETE CASCADE;

-- Perfil criado junto com o usuário do Supabase Auth.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tipo TEXT := COALESCE(NEW.raw_user_meta_data->>'tipo', 'cliente');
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
    INSERT INTO public.profissionais (user_id, categoria, descricao)
    VALUES (
      NEW.id,
      NULLIF(NEW.raw_user_meta_data->>'categoria', ''),
      NULLIF(NEW.raw_user_meta_data->>'descricao', '')
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

CREATE OR REPLACE FUNCTION public.prevent_profile_type_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tipo IS DISTINCT FROM OLD.tipo THEN
    RAISE EXCEPTION 'O tipo de conta não pode ser alterado';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_prevent_tipo_change ON public.profiles;
CREATE TRIGGER profiles_prevent_tipo_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.prevent_profile_type_change();

-- A função evita políticas recursivas ao checar se alguém participa do pedido.
CREATE OR REPLACE FUNCTION public.pode_acessar_pedido(p_pedido_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pedidos p
    WHERE p.id = p_pedido_id AND p.cliente_id = auth.uid()
  ) OR EXISTS (
    SELECT 1
    FROM public.orcamentos o
    JOIN public.profissionais pro ON pro.id = o.profissional_id
    WHERE o.pedido_id = p_pedido_id
      AND pro.user_id = auth.uid()
      AND o.status IN ('pendente', 'aceito')
  );
$$;

-- Profissionais disponíveis da categoria podem ver as fotos de um pedido aberto
-- antes de enviar um orçamento; mensagens continuam restritas aos participantes.
CREATE OR REPLACE FUNCTION public.pode_acessar_fotos_pedido(p_pedido_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pedidos p
    WHERE p.id = p_pedido_id AND p.cliente_id = auth.uid()
  ) OR EXISTS (
    SELECT 1
    FROM public.orcamentos o
    JOIN public.profissionais pro ON pro.id = o.profissional_id
    WHERE o.pedido_id = p_pedido_id
      AND pro.user_id = auth.uid()
      AND o.status IN ('pendente', 'aceito')
  ) OR EXISTS (
    SELECT 1
    FROM public.pedidos p
    JOIN public.profissionais pro
      ON pro.user_id = auth.uid()
     AND pro.categoria = p.categoria
     AND pro.disponivel = TRUE
    WHERE p.id = p_pedido_id AND p.status = 'aberto'
  );
$$;

-- Cada conversa pertence a um único profissional e ao cliente do pedido.
CREATE OR REPLACE FUNCTION public.pode_acessar_conversa(p_pedido_id UUID, p_profissional_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pedidos p
    JOIN public.orcamentos o ON o.pedido_id = p.id
    JOIN public.profissionais pro ON pro.id = o.profissional_id
    WHERE p.id = p_pedido_id
      AND pro.id = p_profissional_id
      AND o.status IN ('pendente', 'aceito')
      AND (p.cliente_id = auth.uid() OR pro.user_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.pode_acessar_pedido(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_pedido(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.pode_acessar_fotos_pedido(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_fotos_pedido(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.pode_acessar_conversa(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_conversa(UUID, UUID) TO authenticated;

-- O usuário acessa o próprio perfil; perfis de profissionais são visíveis
-- para que clientes possam consultar o catálogo.
DROP POLICY IF EXISTS profiles_select_self_or_professionals ON profiles;
CREATE POLICY profiles_select_self_or_professionals
  ON profiles FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM profissionais p WHERE p.user_id = profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_insert_self ON profiles;
CREATE POLICY profiles_insert_self
  ON profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_self ON profiles;
CREATE POLICY profiles_update_self
  ON profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profissionais_read_authenticated ON profissionais;
CREATE POLICY profissionais_read_authenticated
  ON profissionais FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS profissionais_insert_self ON profissionais;
CREATE POLICY profissionais_insert_self
  ON profissionais FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.tipo = 'profissional'
    )
  );

DROP POLICY IF EXISTS profissionais_update_self ON profissionais;
CREATE POLICY profissionais_update_self
  ON profissionais FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS pedidos_read_owner_or_open ON pedidos;
CREATE POLICY pedidos_read_owner_or_open
  ON pedidos FOR SELECT TO authenticated
  USING (
    cliente_id = (SELECT auth.uid())
    OR (status = 'aberto' AND EXISTS (
      SELECT 1 FROM profissionais pro
      WHERE pro.user_id = (SELECT auth.uid())
        AND pro.disponivel = TRUE
        AND (pedidos.profissional_preferido_id IS NULL OR pedidos.profissional_preferido_id = pro.id)
    ))
    OR (status IN ('agendado', 'em_execucao', 'concluido', 'disputa') AND public.pode_acessar_pedido(id))
  );

DROP POLICY IF EXISTS pedidos_insert_client ON pedidos;
CREATE POLICY pedidos_insert_client
  ON pedidos FOR INSERT TO authenticated
  WITH CHECK (
    cliente_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.tipo = 'cliente'
    )
    AND (
      profissional_preferido_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profissionais_favoritos f
        WHERE f.cliente_id = (SELECT auth.uid())
          AND f.profissional_id = pedidos.profissional_preferido_id
      )
    )
  );

DROP POLICY IF EXISTS pedidos_update_client ON pedidos;

DROP POLICY IF EXISTS orcamentos_read_participants ON orcamentos;
CREATE POLICY orcamentos_read_participants
  ON orcamentos FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profissionais pro
      WHERE pro.id = orcamentos.profissional_id
        AND pro.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM pedidos pedido
      WHERE pedido.id = orcamentos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS orcamentos_insert_professional ON orcamentos;
CREATE POLICY orcamentos_insert_professional
  ON orcamentos FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profissionais pro
      WHERE pro.id = orcamentos.profissional_id
        AND pro.user_id = (SELECT auth.uid())
        AND pro.disponivel = TRUE
    )
    AND EXISTS (
      SELECT 1 FROM pedidos pedido
      WHERE pedido.id = orcamentos.pedido_id
        AND pedido.status = 'aberto'
        AND (pedido.profissional_preferido_id IS NULL OR pedido.profissional_preferido_id = orcamentos.profissional_id)
    )
  );

DROP POLICY IF EXISTS orcamentos_update_professional ON orcamentos;

DROP POLICY IF EXISTS mensagens_select_participants ON mensagens;
CREATE POLICY mensagens_select_participants
  ON mensagens FOR SELECT TO authenticated
  USING (public.pode_acessar_conversa(pedido_id, profissional_id));

DROP POLICY IF EXISTS mensagens_insert_participants ON mensagens;
CREATE POLICY mensagens_insert_participants
  ON mensagens FOR INSERT TO authenticated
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

GRANT SELECT, INSERT ON TABLE public.mensagens TO authenticated;

DROP POLICY IF EXISTS notificacoes_read_own ON notificacoes;
CREATE POLICY notificacoes_read_own
  ON notificacoes FOR SELECT TO authenticated
  USING (usuario_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notificacoes_update_own ON notificacoes;
CREATE POLICY notificacoes_update_own
  ON notificacoes FOR UPDATE TO authenticated
  USING (usuario_id = (SELECT auth.uid()))
  WITH CHECK (usuario_id = (SELECT auth.uid()));

GRANT SELECT ON TABLE public.notificacoes TO authenticated;
GRANT UPDATE (lida) ON TABLE public.notificacoes TO authenticated;

DROP POLICY IF EXISTS avaliacoes_leitura_publica ON public.avaliacoes;
CREATE POLICY avaliacoes_leitura_publica
  ON public.avaliacoes FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS avaliacoes_insercao_cliente ON public.avaliacoes;
CREATE POLICY avaliacoes_insercao_cliente
  ON public.avaliacoes FOR INSERT TO authenticated
  WITH CHECK (
    cliente_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.servicos s
      JOIN public.pedidos p ON p.id = s.pedido_id
      JOIN public.orcamentos o ON o.id = s.orcamento_id
      WHERE s.id = avaliacoes.servico_id
        AND p.cliente_id = (SELECT auth.uid())
        AND s.status = 'concluido'
        AND o.profissional_id = avaliacoes.profissional_id
    )
  );

DROP POLICY IF EXISTS denuncias_insercao_propria ON public.denuncias;

DROP POLICY IF EXISTS chamados_suporte_leitura_participantes ON public.chamados_suporte;
CREATE POLICY chamados_suporte_leitura_participantes
  ON public.chamados_suporte FOR SELECT TO authenticated
  USING (public.pode_acessar_pedido(pedido_id));

DROP POLICY IF EXISTS profissionais_favoritos_leitura_propria ON public.profissionais_favoritos;
CREATE POLICY profissionais_favoritos_leitura_propria
  ON public.profissionais_favoritos FOR SELECT TO authenticated
  USING (cliente_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profissionais_favoritos_insercao_propria ON public.profissionais_favoritos;
CREATE POLICY profissionais_favoritos_insercao_propria
  ON public.profissionais_favoritos FOR INSERT TO authenticated
  WITH CHECK (
    cliente_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.tipo = 'cliente'
    )
    AND EXISTS (
      SELECT 1
      FROM public.servicos s
      JOIN public.pedidos pedido ON pedido.id = s.pedido_id
      JOIN public.orcamentos o ON o.id = s.orcamento_id
      WHERE pedido.cliente_id = (SELECT auth.uid())
        AND s.status = 'concluido'
        AND o.profissional_id = profissionais_favoritos.profissional_id
    )
  );

DROP POLICY IF EXISTS profissionais_favoritos_remocao_propria ON public.profissionais_favoritos;
CREATE POLICY profissionais_favoritos_remocao_propria
  ON public.profissionais_favoritos FOR DELETE TO authenticated
  USING (cliente_id = (SELECT auth.uid()));

GRANT SELECT ON TABLE public.avaliacoes TO anon, authenticated;
GRANT INSERT ON TABLE public.avaliacoes TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.profissionais_favoritos TO authenticated;
REVOKE ALL ON TABLE public.chamados_suporte FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.chamados_suporte TO authenticated;

-- Protege telefone e campos internos contra leitura/alteração direta via API.
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE SELECT (telefone) ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, tipo, created_at) ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, tipo, nome, estado, cidade, created_at) ON TABLE public.profiles TO authenticated;
GRANT INSERT (id, tipo, nome, telefone, estado, cidade) ON TABLE public.profiles TO authenticated;
GRANT UPDATE (nome, telefone, estado, cidade) ON TABLE public.profiles TO authenticated;

-- Avaliação e total de serviços são atualizados somente por funções/triggers do banco.
REVOKE ALL ON TABLE public.profissionais FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, user_id, avaliacao, total_servicos, created_at)
  ON TABLE public.profissionais FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, user_id, categoria, descricao, avaliacao, total_servicos, disponivel, created_at)
  ON TABLE public.profissionais TO authenticated;
GRANT UPDATE (categoria, descricao, disponivel) ON TABLE public.profissionais TO authenticated;

-- Denúncias entram apenas pela função que valida a relação com o pedido.
REVOKE ALL ON TABLE public.denuncias FROM PUBLIC, anon, authenticated;
REVOKE INSERT (denunciante_id, denunciado_id, motivo, detalhes)
  ON TABLE public.denuncias FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS notificacoes_usuario_created_idx
  ON notificacoes (usuario_id, created_at DESC);

CREATE INDEX IF NOT EXISTS avaliacoes_profissional_created_idx
  ON avaliacoes (profissional_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS avaliacoes_servico_unique_idx
  ON avaliacoes (servico_id);
CREATE INDEX IF NOT EXISTS denuncias_created_idx
  ON denuncias (created_at DESC);
CREATE INDEX IF NOT EXISTS chamados_suporte_pedido_created_idx
  ON chamados_suporte (pedido_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS chamados_suporte_um_aberto_por_pedido_idx
  ON chamados_suporte (pedido_id)
  WHERE status IN ('aberto', 'em_analise');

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

DROP TRIGGER IF EXISTS pedidos_notificar_profissionais ON public.pedidos;
CREATE TRIGGER pedidos_notificar_profissionais
  AFTER INSERT ON public.pedidos
  FOR EACH ROW EXECUTE PROCEDURE public.notificar_profissionais_de_pedido();

CREATE OR REPLACE FUNCTION public.notificar_orcamento_recebido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente_id UUID;
  v_nome TEXT;
BEGIN
  SELECT p.cliente_id, COALESCE(prof.nome, 'Um profissional')
    INTO v_cliente_id, v_nome
  FROM public.pedidos p
  JOIN public.profissionais pro ON pro.id = NEW.profissional_id
  LEFT JOIN public.profiles prof ON prof.id = pro.user_id
  WHERE p.id = NEW.pedido_id;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (v_cliente_id, NEW.pedido_id, 'orcamento', 'Novo orçamento recebido', v_nome || ' enviou uma proposta.');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orcamentos_notificar_cliente ON public.orcamentos;
CREATE TRIGGER orcamentos_notificar_cliente
  AFTER INSERT ON public.orcamentos
  FOR EACH ROW EXECUTE PROCEDURE public.notificar_orcamento_recebido();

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

DROP TRIGGER IF EXISTS mensagens_notificar_destinatario ON public.mensagens;
CREATE TRIGGER mensagens_notificar_destinatario
  AFTER INSERT ON public.mensagens
  FOR EACH ROW EXECUTE PROCEDURE public.notificar_mensagem_recebida();

CREATE OR REPLACE FUNCTION public.notificar_atualizacao_servico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente_id UUID;
  v_profissional_id UUID;
  v_titulo TEXT;
  v_descricao TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT p.cliente_id, pro.user_id
    INTO v_cliente_id, v_profissional_id
  FROM public.pedidos p
  JOIN public.orcamentos o ON o.id = NEW.orcamento_id
  JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE p.id = NEW.pedido_id;

  v_titulo := CASE NEW.status
    WHEN 'agendado' THEN 'Serviço agendado'
    WHEN 'em_execucao' THEN 'Serviço iniciado'
    WHEN 'aguardando_confirmacao' THEN 'Confirmação necessária'
    WHEN 'concluido' THEN 'Serviço concluído'
    ELSE 'Atualização do serviço'
  END;
  v_descricao := CASE NEW.status
    WHEN 'agendado' THEN 'O orçamento foi aceito e o serviço está agendado.'
    WHEN 'em_execucao' THEN 'O profissional registrou o início do serviço.'
    WHEN 'aguardando_confirmacao' THEN 'Confira o resultado e confirme a conclusão.'
    WHEN 'concluido' THEN 'A conclusão foi confirmada no app.'
    ELSE 'O status do serviço foi atualizado.'
  END;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (v_cliente_id, NEW.pedido_id, 'servico', v_titulo, v_descricao);
  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  VALUES (v_profissional_id, NEW.pedido_id, 'servico', v_titulo, v_descricao);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS servicos_notificar_participantes ON public.servicos;
CREATE TRIGGER servicos_notificar_participantes
  AFTER INSERT OR UPDATE ON public.servicos
  FOR EACH ROW EXECUTE PROCEDURE public.notificar_atualizacao_servico();

-- Mantém o total público do profissional alinhado aos serviços concluídos.
CREATE OR REPLACE FUNCTION public.recalcular_total_servicos_profissional()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profissional_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT o.profissional_id INTO v_profissional_id
  FROM public.orcamentos o
  WHERE o.id = NEW.orcamento_id;

  UPDATE public.profissionais pro
  SET total_servicos = (
    SELECT COUNT(*)::INT
    FROM public.servicos s
    JOIN public.orcamentos o ON o.id = s.orcamento_id
    WHERE o.profissional_id = v_profissional_id
      AND s.status = 'concluido'
  )
  WHERE pro.id = v_profissional_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS servicos_atualizar_total_profissional ON public.servicos;
CREATE TRIGGER servicos_atualizar_total_profissional
  AFTER INSERT OR UPDATE OF status ON public.servicos
  FOR EACH ROW EXECUTE PROCEDURE public.recalcular_total_servicos_profissional();

UPDATE public.profissionais pro
SET total_servicos = (
  SELECT COUNT(*)::INT
  FROM public.servicos s
  JOIN public.orcamentos o ON o.id = s.orcamento_id
  WHERE o.profissional_id = pro.id
    AND s.status = 'concluido'
);

CREATE INDEX IF NOT EXISTS mensagens_pedido_profissional_created_at_idx
  ON mensagens (pedido_id, profissional_id, created_at);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'obrafacil-pedidos',
  'obrafacil-pedidos',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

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

DROP POLICY IF EXISTS obrafacil_pedido_fotos_select ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'obrafacil-pedidos'
    AND public.pode_acessar_fotos_pedido(SPLIT_PART(name, '/', 1)::UUID)
  );

DROP POLICY IF EXISTS obrafacil_pedido_fotos_insert ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'obrafacil-pedidos'
    AND SPLIT_PART(name, '/', 2) = (SELECT auth.uid())::TEXT
    AND EXISTS (
      SELECT 1 FROM pedidos p
      WHERE p.id = SPLIT_PART(name, '/', 1)::UUID
        AND p.cliente_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS obrafacil_pedido_fotos_delete ON storage.objects;
CREATE POLICY obrafacil_pedido_fotos_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'obrafacil-pedidos'
    AND SPLIT_PART(name, '/', 2) = (SELECT auth.uid())::TEXT
    AND EXISTS (
      SELECT 1 FROM pedidos p
      WHERE p.id = SPLIT_PART(name, '/', 1)::UUID
        AND p.cliente_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS obrafacil_chat_anexos_select ON storage.objects;
CREATE POLICY obrafacil_chat_anexos_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'obrafacil-chat'
    AND public.pode_acessar_conversa(
      SPLIT_PART(name, '/', 1)::UUID,
      SPLIT_PART(name, '/', 2)::UUID
    )
  );

DROP POLICY IF EXISTS obrafacil_chat_anexos_insert ON storage.objects;
CREATE POLICY obrafacil_chat_anexos_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'obrafacil-chat'
    AND SPLIT_PART(name, '/', 3) = (SELECT auth.uid())::TEXT
    AND public.pode_acessar_conversa(
      SPLIT_PART(name, '/', 1)::UUID,
      SPLIT_PART(name, '/', 2)::UUID
    )
  );

DROP POLICY IF EXISTS servicos_read_participants ON servicos;
CREATE POLICY servicos_read_participants
  ON servicos FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM pedidos pedido
      WHERE pedido.id = servicos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM orcamentos orc
      JOIN profissionais pro ON pro.id = orc.profissional_id
      WHERE orc.id = servicos.orcamento_id
        AND pro.user_id = (SELECT auth.uid())
    )
  );

-- Aceite de orçamento e criação do serviço ocorrem em uma única transação.
-- O UUID fornece bytes aleatórios fortes; rejeição evita viés na conversão para 4 dígitos.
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT o.pedido_id
    INTO v_pedido_id
  FROM public.orcamentos o
  JOIN public.pedidos p ON p.id = o.pedido_id
  WHERE o.id = p_orcamento_id
    AND p.cliente_id = auth.uid()
    AND p.status IN ('aberto', 'em_orcamento')
    AND o.status = 'pendente'
  FOR UPDATE OF o, p;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Orçamento indisponível para este cliente';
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
    COALESCE((SELECT o.data_agendamento_proposto FROM public.orcamentos o WHERE o.id = p_orcamento_id), NOW()),
    public.obrafacil_pin_aleatorio()
  )
  RETURNING id INTO v_servico_id;

  RETURN v_servico_id;
END;
$$;

REVOKE ALL ON FUNCTION public.aceitar_orcamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceitar_orcamento(UUID) TO authenticated;

-- Mostra apenas médias de propostas aceitas, com amostra mínima para reduzir risco de identificação.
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

-- O código só pode ser consultado pelo cliente vinculado ao serviço.
-- Ele fica disponível desde o agendamento; o cliente deve compartilhá-lo
-- somente depois de conferir o trabalho.
REVOKE SELECT ON TABLE public.servicos FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, pedido_id, orcamento_id, valor_retido, status, data_agendamento, data_conclusao, created_at)
  ON TABLE public.servicos TO authenticated;

CREATE OR REPLACE FUNCTION public.codigo_confirmacao_cliente(p_servico_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_codigo TEXT;
BEGIN
  SELECT s.codigo_confirmacao INTO v_codigo
  FROM public.servicos s
  JOIN public.pedidos p ON p.id = s.pedido_id
  WHERE s.id = p_servico_id
    AND p.cliente_id = auth.uid()
    AND s.status IN ('agendado', 'em_execucao', 'aguardando_confirmacao');

  IF v_codigo IS NULL THEN
    RAISE EXCEPTION 'Código ainda indisponível';
  END IF;
  RETURN v_codigo;
END;
$$;

CREATE OR REPLACE FUNCTION public.iniciar_servico(p_servico_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.servicos s
  SET status = 'em_execucao'
  FROM public.orcamentos o, public.profissionais pro
  WHERE s.id = p_servico_id
    AND s.status = 'agendado'
    AND o.id = s.orcamento_id
    AND pro.id = o.profissional_id
    AND pro.user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;

  UPDATE public.pedidos
  SET status = 'em_execucao'
  WHERE id = (SELECT s.pedido_id FROM public.servicos s WHERE s.id = p_servico_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.solicitar_confirmacao_servico(p_servico_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.servicos s
  SET status = 'aguardando_confirmacao'
  FROM public.orcamentos o, public.profissionais pro
  WHERE s.id = p_servico_id
    AND s.status = 'em_execucao'
    AND o.id = s.orcamento_id
    AND pro.id = o.profissional_id
    AND pro.user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_conclusao_servico(p_servico_id UUID, p_codigo TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido_id UUID;
  v_codigo_correto TEXT;
  v_tentativas SMALLINT;
BEGIN
  SELECT s.pedido_id, s.codigo_confirmacao, s.confirmacao_tentativas
    INTO v_pedido_id, v_codigo_correto, v_tentativas
  FROM public.servicos s
  JOIN public.orcamentos o ON o.id = s.orcamento_id
  JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE s.id = p_servico_id
    AND s.status = 'aguardando_confirmacao'
    AND pro.user_id = auth.uid()
  FOR UPDATE OF s;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Serviço indisponível para este profissional';
  END IF;

  IF v_tentativas >= 5 THEN
    RAISE EXCEPTION 'Limite de tentativas excedido. Peça ao cliente para solicitar suporte.';
  END IF;

  IF v_codigo_correto IS DISTINCT FROM p_codigo THEN
    UPDATE public.servicos
    SET confirmacao_tentativas = confirmacao_tentativas + 1
    WHERE id = p_servico_id;
    RETURN FALSE;
  END IF;

  UPDATE public.servicos
  SET status = 'concluido', data_conclusao = NOW()
  WHERE id = p_servico_id;

  UPDATE public.pedidos
  SET status = 'concluido'
  WHERE id = v_pedido_id;
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.recalcular_avaliacao_profissional()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profissionais pro
  SET avaliacao = COALESCE((
    SELECT ROUND(AVG(a.nota)::numeric, 2)
    FROM public.avaliacoes a
    WHERE a.profissional_id = NEW.profissional_id
  ), 5.0)
  WHERE pro.id = NEW.profissional_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS avaliacoes_recalcular_profissional ON public.avaliacoes;
CREATE TRIGGER avaliacoes_recalcular_profissional
  AFTER INSERT ON public.avaliacoes
  FOR EACH ROW EXECUTE PROCEDURE public.recalcular_avaliacao_profissional();

CREATE OR REPLACE FUNCTION public.criar_avaliacao(
  p_servico_id UUID,
  p_profissional_id UUID,
  p_nota INT,
  p_comentario TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente_id UUID;
  v_profissional_real UUID;
  v_status TEXT;
  v_avaliacao_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;
  IF p_nota IS NULL OR p_nota < 1 OR p_nota > 5 THEN
    RAISE EXCEPTION 'A nota deve estar entre 1 e 5';
  END IF;
  IF p_comentario IS NOT NULL AND CHAR_LENGTH(BTRIM(p_comentario)) > 2000 THEN
    RAISE EXCEPTION 'O depoimento deve ter no máximo 2.000 caracteres';
  END IF;

  SELECT p.cliente_id, o.profissional_id, s.status
    INTO v_cliente_id, v_profissional_real, v_status
  FROM public.servicos s
  JOIN public.pedidos p ON p.id = s.pedido_id
  JOIN public.orcamentos o ON o.id = s.orcamento_id
  WHERE s.id = p_servico_id
  FOR UPDATE OF s;

  IF v_cliente_id IS DISTINCT FROM auth.uid()
     OR v_profissional_real IS DISTINCT FROM p_profissional_id
     OR v_status IS DISTINCT FROM 'concluido' THEN
    RAISE EXCEPTION 'Somente o cliente pode avaliar o profissional após a conclusão do serviço';
  END IF;

  INSERT INTO public.avaliacoes (servico_id, cliente_id, profissional_id, nota, comentario)
  VALUES (p_servico_id, auth.uid(), p_profissional_id, p_nota, NULLIF(BTRIM(p_comentario), ''))
  RETURNING id INTO v_avaliacao_id;

  RETURN v_avaliacao_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.enviar_denuncia(
  p_denunciado_id UUID,
  p_motivo TEXT,
  p_detalhes TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_denuncia_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;
  IF p_denunciado_id = auth.uid() THEN
    RAISE EXCEPTION 'Não é possível denunciar o próprio perfil';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.pedidos p
    JOIN public.orcamentos o ON o.pedido_id = p.id
    JOIN public.profissionais pro ON pro.id = o.profissional_id
    WHERE p.cliente_id = auth.uid()
      AND pro.user_id = p_denunciado_id
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.pedidos p
    JOIN public.orcamentos o ON o.pedido_id = p.id
    JOIN public.profissionais pro ON pro.id = o.profissional_id
    WHERE pro.user_id = auth.uid()
      AND p.cliente_id = p_denunciado_id
  ) THEN
    RAISE EXCEPTION 'Só é possível denunciar perfis que participaram de um pedido seu';
  END IF;
  IF p_motivo IS NULL OR CHAR_LENGTH(BTRIM(p_motivo)) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Selecione um motivo válido para a denúncia';
  END IF;
  IF p_detalhes IS NOT NULL AND CHAR_LENGTH(BTRIM(p_detalhes)) > 2000 THEN
    RAISE EXCEPTION 'Os detalhes devem ter no máximo 2.000 caracteres';
  END IF;

  INSERT INTO public.denuncias (denunciante_id, denunciado_id, motivo, detalhes)
  VALUES (auth.uid(), p_denunciado_id, BTRIM(p_motivo), NULLIF(BTRIM(p_detalhes), ''))
  RETURNING id INTO v_denuncia_id;

  RETURN v_denuncia_id;
END;
$$;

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

REVOKE ALL ON FUNCTION public.codigo_confirmacao_cliente(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.iniciar_servico(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.solicitar_confirmacao_servico(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirmar_conclusao_servico(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recalcular_avaliacao_profissional() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.criar_avaliacao(UUID, UUID, INT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.enviar_denuncia(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.abrir_chamado_suporte(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancelar_chamado_suporte(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.codigo_confirmacao_cliente(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_servico(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.solicitar_confirmacao_servico(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_conclusao_servico(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.criar_avaliacao(UUID, UUID, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enviar_denuncia(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.abrir_chamado_suporte(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_chamado_suporte(UUID) TO authenticated;

-- Cancelamento protegido do lado do servidor, limitado ao dono de pedidos sem serviço aceito.
CREATE OR REPLACE FUNCTION public.cancelar_pedido_cliente(p_pedido_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária';
  END IF;

  SELECT p.id
    INTO v_pedido_id
  FROM public.pedidos p
  WHERE p.id = p_pedido_id
    AND p.cliente_id = auth.uid()
    AND p.status IN ('aberto', 'em_orcamento')
    AND NOT EXISTS (
      SELECT 1 FROM public.servicos s WHERE s.pedido_id = p.id
    )
  FOR UPDATE;

  IF v_pedido_id IS NULL THEN
    RAISE EXCEPTION 'Este pedido não pode ser cancelado. Atualize a tela e confira o status.';
  END IF;

  UPDATE public.pedidos
  SET status = 'cancelado'
  WHERE id = v_pedido_id;

  INSERT INTO public.notificacoes (usuario_id, pedido_id, tipo, titulo, descricao)
  SELECT DISTINCT pro.user_id, v_pedido_id, 'pedido', 'Pedido cancelado',
         'O cliente encerrou este pedido. Não envie novas propostas.'
  FROM public.orcamentos o
  JOIN public.profissionais pro ON pro.id = o.profissional_id
  WHERE o.pedido_id = v_pedido_id
    AND o.status = 'pendente'
    AND pro.user_id IS NOT NULL
    AND pro.user_id <> auth.uid()
  ON CONFLICT DO NOTHING;

  UPDATE public.orcamentos
  SET status = 'recusado'
  WHERE pedido_id = v_pedido_id
    AND status = 'pendente';

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_pedido_cliente(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_pedido_cliente(UUID) TO authenticated;

-- Retorna os dados completos somente para a pessoa autenticada dona do perfil.
CREATE OR REPLACE FUNCTION public.perfil_atual()
RETURNS JSONB
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'tipo', p.tipo,
    'nome', p.nome,
    'telefone', p.telefone,
    'estado', p.estado,
    'cidade', p.cidade,
    'created_at', p.created_at
  )
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.perfil_atual() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perfil_atual() TO authenticated;

-- Atualiza painéis, mensagens e notificações pelo Supabase Realtime.
DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['profissionais', 'servicos', 'mensagens', 'notificacoes', 'chamados_suporte'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$$;

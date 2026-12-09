-- Guarda o endereço completo em uma tabela privada separada do pedido público.
-- IMPORTANTE: a aplicação precisa enviar somente bairro/região em pedidos.bairro_regiao
-- e gravar o endereço completo nesta tabela. Este SQL não copia nem sanitiza
-- valores antigos de pedidos.localizacao, pois não é possível distinguir com
-- segurança um endereço de um bairro apenas pelo texto existente.
BEGIN;

CREATE TABLE IF NOT EXISTS public.pedido_enderecos (
  pedido_id UUID PRIMARY KEY REFERENCES public.pedidos(id) ON DELETE CASCADE,
  endereco_completo TEXT NOT NULL
    CHECK (CHAR_LENGTH(BTRIM(endereco_completo)) BETWEEN 3 AND 300)
);

ALTER TABLE public.pedido_enderecos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pedido_enderecos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.pedido_enderecos TO authenticated;
GRANT UPDATE (endereco_completo) ON TABLE public.pedido_enderecos TO authenticated;

DROP POLICY IF EXISTS pedido_enderecos_select_participantes ON public.pedido_enderecos;
CREATE POLICY pedido_enderecos_select_participantes
  ON public.pedido_enderecos FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.pedidos pedido
      WHERE pedido.id = pedido_enderecos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.pedidos pedido
      JOIN public.orcamentos orcamento ON orcamento.pedido_id = pedido.id
      JOIN public.profissionais profissional ON profissional.id = orcamento.profissional_id
      WHERE pedido.id = pedido_enderecos.pedido_id
        AND orcamento.status = 'aceito'
        AND pedido.status IN ('agendado', 'em_execucao', 'disputa')
        AND profissional.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS pedido_enderecos_insert_cliente ON public.pedido_enderecos;
CREATE POLICY pedido_enderecos_insert_cliente
  ON public.pedido_enderecos FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.pedidos pedido
      WHERE pedido.id = pedido_enderecos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS pedido_enderecos_update_cliente ON public.pedido_enderecos;
CREATE POLICY pedido_enderecos_update_cliente
  ON public.pedido_enderecos FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.pedidos pedido
      WHERE pedido.id = pedido_enderecos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.pedidos pedido
      WHERE pedido.id = pedido_enderecos.pedido_id
        AND pedido.cliente_id = (SELECT auth.uid())
    )
  );

COMMIT;

-- APLICAR SÓ DEPOIS DO DEPLOY DO APP.
-- O app implantado precisa gravar/ler bairro_regiao e usar pedido_enderecos
-- para o endereço completo antes de remover pedidos.localizacao.
-- Nenhum dado é copiado nem apagado de outra coluna. RESTRICT evita remover
-- dependências não conhecidas automaticamente; a migração falha se houver alguma.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pedidos'
      AND column_name = 'bairro_regiao'
  ) THEN
    RAISE EXCEPTION 'Crie pedidos.bairro_regiao antes de remover localizacao';
  END IF;

  IF pg_catalog.to_regclass('public.pedido_enderecos') IS NULL THEN
    RAISE EXCEPTION 'Crie pedido_enderecos antes de remover localizacao';
  END IF;
END;
$$;

ALTER TABLE public.pedidos
  DROP COLUMN IF EXISTS localizacao RESTRICT;

COMMIT;

-- Localização pública e aproximada do pedido, sem copiar dados legados.
BEGIN;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS bairro_regiao TEXT;

ALTER TABLE public.pedidos
  DROP CONSTRAINT IF EXISTS pedidos_bairro_regiao_check;

ALTER TABLE public.pedidos
  ADD CONSTRAINT pedidos_bairro_regiao_check
  CHECK (
    bairro_regiao IS NULL
    OR CHAR_LENGTH(BTRIM(bairro_regiao)) BETWEEN 2 AND 80
  );

COMMIT;

-- Notifica profissionais da especialidade e da região corretas.
-- Execute depois das migrações de categorias e cobertura por município.
BEGIN;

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
    LEFT(NEW.descricao, 160)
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

COMMIT;

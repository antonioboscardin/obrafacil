# Plano de produto e conclusão do ObraFácil

Este plano registra o estado real do projeto e organiza o caminho até uma primeira versão pública. O foco recomendado é conectar clientes a profissionais de obras, reparos e serviços residenciais em todo o Brasil. O catálogo deve ser ampliável; não é prático tentar listar literalmente toda ocupação existente no país.

## Estado atual

### Já existe no código local

- Cadastro e login de clientes e profissionais com Supabase Auth.
- Seleção de UF e município pela lista do IBGE.
- Publicação de pedidos em modo rápido ou para comparar propostas.
- Propostas com valor/hora, estimativa de horas, materiais, deslocamento, prazo e validade.
- Conversas com mensagens e anexos, notificações e acompanhamento do pedido.
- PIN para confirmar a conclusão, avaliações, favoritos, denúncias e chamados de suporte.
- Painel profissional, filtros, tema claro/escuro, central anti-golpe e simulador de custos.
- Versão instalável como PWA, com interface disponível offline; ações Supabase precisam de internet.
- Catálogo nacional carregado do Supabase com 24 categorias residenciais ativas e seleção de até 10 especialidades por profissional.
- Migração do catálogo nacional aplicada no Supabase; não depende mais das três opções antigas para exibir as categorias.
- Painel administrativo local implementado para suporte, denúncias e manutenção de categorias. A migração correspondente foi aplicada e verificada no Supabase; nenhuma conta foi autorizada ainda.
- Configuração local de cobertura profissional para até 30 municípios e busca de pedidos por especialidade/município, com migração RLS preparada mas ainda não aplicada.
- Migração local preparada para gerar PINs de conclusão com bytes aleatórios fortes e distribuição uniforme; ainda não aplicada ao Supabase.
- Migração local preparada para avisar profissionais por todas as especialidades escolhidas e por município atendido; ainda não aplicada ao Supabase.

### Limites que impedem dizer que está pronto

- A lista inicial tem 24 serviços residenciais, não literalmente todas as profissões brasileiras. O painel para cadastrar e ativar categorias existe localmente; falta autorizar a conta responsável para usar o painel.
- A estimativa fixa de custo cobre apenas encanador, eletricista e pedreiro. Para as outras categorias, o app só mostra histórico quando houver pelo menos cinco propostas aceitas na região; propostas não comprovam pagamento.
- Cobertura em vários municípios está pronta no código local; falta aplicar `supabase-areas-atendimento-migration.sql` e validar a regra RLS. Cálculo por distância/raio ainda não existe.
- O app não processa pagamentos nem retém valores. A etapa de pagamento protegido ainda precisa de provedor, regras de taxas, estorno e disputa.
- O app está local, sem publicação pública/HTTPS. Autenticação e recuperação de senha precisam ser configuradas para o domínio escolhido.
- Denúncias e chamados poderão ser analisados no painel administrativo local depois que uma conta autorizada for cadastrada. Ainda falta uma operação de atendimento com pessoas responsáveis por analisar os casos.

## Plano de implementação

### 1. Catálogo nacional de serviços

O código e a migração aplicada implementam categorias vindas do banco, com identificador, nome, grupo, descrição e estado ativo/inativo. Profissionais podem selecionar várias especialidades, até dez, e a migração preservou as categorias atuais. O painel administrativo para manter o catálogo existe localmente; sua migração foi aplicada e o acesso de conta está pendente para uma etapa posterior.

Catálogo inicial sugerido para obras, manutenção e serviços residenciais:

- Hidráulica e encanamento.
- Elétrica residencial.
- Pedreiro e alvenaria.
- Pintura e acabamento.
- Pisos, azulejos e revestimentos.
- Gesso e drywall.
- Telhados, calhas e impermeabilização.
- Marcenaria, carpintaria e montagem de móveis.
- Serralheria, solda, portões e grades.
- Vidraçaria.
- Ar-condicionado e climatização.
- Instalação e reparo de eletrodomésticos.
- Chaveiro e fechaduras.
- Jardinagem e paisagismo.
- Piscinas.
- Limpeza residencial e pós-obra.
- Dedetização e controle de pragas.
- Mudanças, fretes e montagem/desmontagem.

Esse é um ponto de partida, não uma lista fechada. Categorias novas deverão ser adicionáveis sem alterar componentes da interface nem recriar tabelas. Atividades que exigem licença ou cuidado especial poderão receber avisos e campos próprios antes de serem liberadas.

**Critério de conclusão:** cliente consegue pedir qualquer categoria ativa; profissional consegue selecionar várias; catálogo, busca, filtros, propostas, favoritos e simulador usam as categorias vindas do banco; os três tipos atuais continuam acessíveis após a migração.

### 2. Fluxo de contratação e confiança

- Revisar o fluxo completo: cadastro → pedido com local e fotos → atendimento rápido ou comparação → proposta → aceite de escopo e valor → agenda → chat → PIN → avaliação.
- Tornar claros o valor total, a cobrança por hora, os materiais, o deslocamento e o que ficou combinado.
- Manter alertas anti-golpe e o PIN sob controle do cliente; não declarar pagamento como protegido antes de haver integração real.
- Criar processo de verificação de profissionais e regras de moderação. Um selo só deve aparecer depois de uma verificação real.

**Critério de conclusão:** cada mudança de estado é autorizada pelo participante correto e pelo servidor; o cliente e o profissional veem o mesmo escopo aceito; disputa e cancelamento seguem regras visíveis.

### 3. Pagamento dentro do app

Desenhar a integração depois de comparar opções e confirmar as taxas e os requisitos do provedor. O fluxo deverá registrar pagamento, repasse, estorno e disputa no servidor; nunca guardar dados de cartão no ObraFácil. Não simular uma cobrança real com um botão ou estado falso.

**Critério de conclusão:** só considerar pagamento integrado depois de um teste autorizado em ambiente de testes do provedor e de regras de produção revisadas. Até lá, o app deve informar claramente que o pagamento é combinado fora dele.

### 4. Operação e lançamento nacional

- Criar área administrativa protegida para analisar denúncias, chamados, categorias e contas bloqueadas.
- Configurar hospedagem HTTPS, domínio, rotas, variáveis de ambiente e URLs de autenticação do Supabase.
- Definir política de privacidade, termos, retenção de anexos, suporte e processo para exclusão de conta/dados.
- Preparar logs de erros, backup, limites de upload e revisão das regras RLS antes de abrir ao público.
- Validar o fluxo em celular e computador com contas de cliente e profissional separadas.

**Critério de conclusão:** uma pessoa consegue criar conta, contratar e acompanhar o serviço no endereço público; a equipe consegue responder a uma denúncia; os dados privados permanecem restritos.

## Ordem recomendada

1. Continuar implementando e revisando melhorias localmente, mantendo as migrações pendentes agrupadas.
2. Revisar segurança e os estados do fluxo de contratação, inclusive upload, notificações e PIN de conclusão.
3. Quando o lote estiver pronto, revisar e aplicar juntas as migrações pendentes de cobertura, notificações por especialidade e PIN; depois validar o RLS e os avisos em contas separadas.
4. Retomar a autorização da conta administrativa somente em etapa posterior, conforme decisão do responsável pelo app.
5. Preparar publicação HTTPS e configurar os endereços de autenticação.
6. Só então decidir e integrar pagamentos, depois de conhecer as taxas.

A autorização da conta administrativa ficou anotada para uma etapa posterior, conforme decisão do responsável pelo app. Nenhuma conta está liberada no momento.

O atalho `ABRIR-OBRAFACIL.bat` serve para iniciar a versão local neste computador. Ele não publica o app nem substitui as etapas de lançamento acima.

# ObraFácil

![Em desenvolvimento](https://img.shields.io/badge/status-em%20desenvolvimento-orange)

O ObraFácil é um marketplace para conectar clientes a profissionais de serviços residenciais.  
Clientes podem publicar pedidos, receber propostas e acompanhar serviços.  
O app oferece conversas com anexos, avaliações, favoritos e confirmação de conclusão por PIN.  
A interface é uma PWA em português, com dados e autenticação integrados ao Supabase.

## Stack

- React 19 e TypeScript
- Vite 7 e Tailwind CSS
- Supabase Auth, Postgres, Storage e Realtime
- PWA com `vite-plugin-pwa` e Workbox

## Rodar localmente

Requisitos: Node.js e npm.

```powershell
npm install
Copy-Item .env.example .env
```

Preencha `.env` localmente com as configurações do projeto Supabase. Os nomes das variáveis estão em `.env.example`; não coloque valores reais nesse arquivo.

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Depois, inicie o servidor:

```powershell
npm run dev
```

Verificações disponíveis:

```powershell
npm run lint
npm run build
```

O funcionamento dos recursos ligados ao banco depende de as migrações necessárias estarem aplicadas no Supabase. Confira o estado do banco antes de executar qualquer script SQL.

## Status e próximos passos

O projeto está em desenvolvimento. O código atual inclui fluxos de conta de cliente e profissional, pedidos, propostas, conversa, acompanhamento, PIN, avaliações, favoritos e suporte. Pagamentos dentro do aplicativo ainda não estão implementados.

Próximos passos: confirmar quais migrações estão instaladas no Supabase, validar os fluxos completos com contas de cliente e profissional e preparar a hospedagem pública da PWA.

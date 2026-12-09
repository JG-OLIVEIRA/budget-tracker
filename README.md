# Budget Tracker

Controle de gastos pessoal em que a IA categoriza os lançamentos, aponta as categorias que precisam de atenção e sugere onde economizar. Requisitos completos em [prd.md](prd.md).

**Stack:** Next.js 16 (App Router, Cache Components) · Tailwind 4 · Supabase (Postgres + Auth + RLS) · Claude API (a partir da Fase 1)

## Setup

1. **Criar o projeto no Supabase** em [supabase.com](https://supabase.com) (o plano gratuito basta).

2. **Variáveis de ambiente:** copie `.env.example` para `.env.local` e preencha com a URL e a publishable key (Project Settings → API) e com o seu e-mail em `OWNER_EMAIL`.

3. **Aplicar o schema:**

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link --project-ref <ref-do-projeto>
   ```

   ```bash
   npx supabase db push
   ```

4. **Liberar o seu e-mail.** No SQL Editor do Supabase, rode:

   ```sql
   insert into private.allowed_emails (email) values ('voce@exemplo.com');
   ```

   Só os e-mails dessa tabela conseguem criar conta, mesmo que alguém chame a API diretamente com a chave pública.

5. **Configurar as URLs de Auth.** Em Authentication → URL Configuration, defina **Site URL** = `http://localhost:3000` e adicione `http://localhost:3000/auth/confirm` às **Redirect URLs**. Em produção, use o domínio do deploy.

6. **Rodar:**

   ```bash
   npm install
   ```

   ```bash
   npm run dev
   ```

   Abra http://localhost:3000, informe o seu e-mail e clique no link recebido. As 14 categorias base são criadas automaticamente no primeiro login.

## Estrutura

```
src/
  proxy.ts                 # renova a sessão e redireciona para /login (Next 16: substitui o middleware)
  lib/supabase/            # clientes Supabase (server e proxy)
  app/
    page.tsx               # dashboard (placeholder da Fase 0)
    login/                 # magic link restrito ao OWNER_EMAIL
    auth/confirm/          # callback do magic link
    auth/signout/          # logout (POST)
supabase/migrations/       # schema, RLS, categorias base e allowlist de e-mail
```

## Segurança

- **RLS** em todas as tabelas: cada linha pertence a `auth.uid()`.
- **Dupla trava de acesso:** o app só envia o link para `OWNER_EMAIL`, e o banco rejeita a criação de contas fora de `private.allowed_emails`.
- A tela de login dá a mesma resposta para qualquer e-mail, para não revelar quem é o dono.

## Roadmap

Fases 0 a 4 descritas no [PRD §11](prd.md#11-roadmap). **Fase 0 concluída.**

# Budget Tracker

Controle de gastos pessoal em que a IA categoriza os lançamentos, aponta as categorias que precisam de atenção e sugere onde economizar. Requisitos completos em [prd.md](prd.md).

**Stack:** Next.js 16 (App Router, Cache Components) · Tailwind 4 · Supabase (Postgres + Auth + RLS) · Claude API (Haiku 5.5 para categorizar, Sonnet 5.5 para sugestões e resumos)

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

   > **Sem `db push`?** (ex.: rede sem IPv6) Rode cada arquivo de `supabase/migrations/`, em ordem, no SQL Editor.

   **Claude API:** preencha `ANTHROPIC_API_KEY` em `.env.local` (a conta precisa ter créditos). Sem ela o app funciona, mas os gastos entram em "Outros" e vão para a fila de revisão, e não há sugestões nem texto nos resumos.

5. **Configurar as URLs de Auth.** Em Authentication → URL Configuration, defina **Site URL** = `http://localhost:3000` e adicione `http://localhost:3000/auth/confirm` às **Redirect URLs**. Em produção, use o domínio do deploy.

6. **Rodar:**

   ```bash
   npm install
   ```

   ```bash
   npm run dev
   ```

   Abra http://localhost:3000, informe o seu e-mail e clique no link recebido. As 14 categorias base são criadas automaticamente no primeiro login.

## Como usar

- **Painel (`/`)**: anote um gasto do jeito que fala (`ifood sexta 58,40`), confira a prévia (categoria e confiança) e tecle Enter. Mostra renda, gasto, sobra e projeção do mês, as categorias que precisam de atenção, os cards de sugestão da IA, a distribuição por categoria e a tendência de 6 meses.
- **Renda (`/renda`)**: salário (conta todo mês a partir da data; "Mudou de valor" preserva o histórico) e entradas avulsas.
- **Gastos (`/gastos`)**: lista por mês com filtro por categoria e busca, formulário estruturado, edição, exclusão e exportação CSV/JSON.
- **Revisar (`/revisar`)**: gastos com confiança < 60% e propostas de categoria nova (aceitar, renomear, recusar).
- **Categorias (`/categorias`)**: criar, renomear, mudar cor, arquivar, mesclar; regras por estabelecimento (aprendidas após 2 correções iguais, ou manuais).
- **Resumos (`/relatorios`)**: fechamento mensal. É gerado sozinho na primeira visita ao painel nos 7 primeiros dias do mês, ou sob demanda.

**Modo convidado (`/convidado`)**: link "Entrar como convidado" no login. Mesmas telas (painel, gastos, renda, revisar, categorias), sem conta: os dados ficam no `localStorage` do navegador e não vão ao servidor. Não usa a Claude API (para ninguém gastar sua chave sem login): a categoria vem de palavras-chave e das regras aprendidas com as correções. Sem cards de sugestão nem resumos mensais. Exporta CSV/JSON e tem "Apagar dados".

Sem cron: as sugestões são recalculadas quando o painel abre, se surgiu um sinal novo (no máximo 1×/hora) ou se passou 1 dia.

## Estrutura

```
src/
  proxy.ts                 # renova a sessão e redireciona para /login (Next 16: substitui o middleware)
  lib/
    supabase/              # clientes Supabase (server e proxy)
    parse-local.ts         # leitura do texto sem IA (valor, data, estabelecimento)
    pipeline.ts            # regra → Claude com few-shot → "Outros / revisar"; correções e regras
    attention.ts           # sinais de atenção e score (desvio, outlier, duplicidade, assinatura, frequência)
    ai/                    # chamadas à Claude: categorização, sugestões, resumo mensal
    guest/                 # modo convidado: store em localStorage, categorização por palavras-chave
  app/
    (app)/                 # páginas logadas: painel, gastos, renda, revisar, categorias, relatórios
    convidado/             # as mesmas telas no modo convidado
  components/views/        # telas compartilhadas pelos dois modos (recebem os dados prontos)
  components/api-context   # operações: Server Actions (logado) ou localStorage (convidado)
    actions/               # Server Actions (validam sessão e entrada)
    api/exportar/          # exportação CSV/JSON
    login/  auth/          # magic link
supabase/migrations/       # schema, RLS, permissões, renda e busca por similaridade
```

## Segurança

- **RLS** em todas as tabelas: cada linha pertence a `auth.uid()`.
- **Dupla trava de acesso:** o app só envia o link para `OWNER_EMAIL`, e o banco rejeita a criação de contas fora de `private.allowed_emails`.
- A tela de login dá a mesma resposta para qualquer e-mail, para não revelar quem é o dono.

## Roadmap

Fases 0 a 4 do [PRD §11](prd.md#11-roadmap) implementadas, mais o cadastro de renda (salário), que o PRD deixava fora do MVP.

# PRD — Budget Tracker com IA

> **Status:** Rascunho v0.1 · **Data:** 2026-12-08 · **Escopo:** MVP de uso pessoal

## 1. Visão geral

App web pessoal para registrar gastos e descobrir **onde o dinheiro está escapando**. O usuário só descreve o gasto em linguagem natural ("uber pro trabalho 23,90"); a **IA identifica a categoria**, detecta **qual categoria precisa de atenção** e gera **sugestões práticas** de economia.

### Problema
- Planilhas e apps tradicionais exigem categorizar tudo à mão, o que leva ao abandono.
- Ver gráficos não diz *o que fazer*: o usuário não sabe qual categoria está fora do normal nem como agir.

### Proposta de valor
1. **Lançamento sem atrito:** texto livre + valor; a IA faz o resto.
2. **Atenção direcionada:** o app aponta 1–3 categorias que merecem cuidado neste mês, com justificativa.
3. **Sugestões acionáveis:** recomendações concretas baseadas nos próprios dados do usuário.

## 2. Objetivos e não-objetivos

### Objetivos (MVP)
- Registrar um gasto em **< 10 segundos**.
- Categorizar automaticamente com **≥ 90% de acerto** após as primeiras correções.
- Destacar categorias que precisam de atenção com base em **desvio do histórico** e **padrões anômalos**.
- Entregar sugestões via **cards no dashboard** e **resumo mensal**.

### Não-objetivos (fora do MVP)
- Import de extrato (CSV/OFX), OCR de recibos, Open Finance.
- Multiusuário, contas compartilhadas, família/casal.
- Chat livre com a IA e notificações por e-mail/push.
- Multimoeda e i18n (somente **BRL** e **pt-BR**).
- Receitas, investimentos, metas de poupança.

## 3. Persona

**Usuário único (o próprio dono do app):** pessoa física no Brasil, usa Pix, cartão e apps como iFood/Uber, quer entender e reduzir gastos sem gastar tempo com categorização manual.

## 4. Decisões do brainstorm

| Tema | Decisão |
|---|---|
| Entrada de gastos | Lançamento manual (descrição livre + valor + data) |
| Categorias | **Híbrido:** lista base + IA pode sugerir novas, que o usuário aprova |
| Critério de "atenção" | **Desvio do histórico** + **padrões anômalos** |
| Entrega das sugestões | **Cards no dashboard** + **resumo mensal** |
| Erro de categorização | Usuário corrige e a **IA aprende** com as correções |
| Usuários | Uso pessoal, login único |
| Locale | BRL + pt-BR |
| Stack | Next.js + Supabase + Claude API |

## 5. Requisitos funcionais

### RF1 — Lançamento de gastos
- RF1.1 Campo único de texto livre, ex.: `ifood sexta 58,40`, `mercado 312`. A IA extrai **descrição, valor, data** (padrão: hoje) e **estabelecimento** quando possível.
- RF1.2 Antes de salvar, mostrar a prévia (valor, data, categoria sugerida, confiança) com edição inline.
- RF1.3 Formulário estruturado alternativo (descrição, valor, data, forma de pagamento opcional).
- RF1.4 Editar e excluir gastos; listagem com filtro por mês e categoria e busca por texto.

### RF2 — Categorização por IA
- RF2.1 **Categorias base:** Alimentação (mercado), Restaurantes & Delivery, Transporte, Moradia, Contas & Serviços, Saúde, Educação, Lazer, Compras, Assinaturas, Cuidados pessoais, Pets, Presentes & Doações, Outros.
- RF2.2 A IA retorna `{categoria, confiança 0–1, justificativa curta}` em JSON estruturado.
- RF2.3 Se a confiança for < 0,6, o gasto é marcado como **"revisar"** e aparece numa fila de revisão.
- RF2.4 **Nova categoria:** quando nenhuma categoria existente serve, a IA pode propor uma (`nova_categoria: "Academia"`). O usuário aprova, renomeia ou recusa (nesse caso, cai em "Outros" ou numa categoria escolhida por ele).
- RF2.5 O usuário pode criar, renomear, mesclar e arquivar categorias manualmente.

### RF3 — Aprendizado com correções
- RF3.1 Toda correção de categoria é registrada (`descrição → categoria correta`).
- RF3.2 **Regras por estabelecimento:** depois de 2 correções consistentes para o mesmo estabelecimento normalizado, cria-se uma regra determinística (sem chamar a IA).
- RF3.3 **Few-shot dinâmico:** as N correções mais parecidas com o novo gasto (por similaridade de texto) entram no prompt como exemplos.
- RF3.4 A tela de configurações lista as regras aprendidas, que podem ser editadas ou removidas.

### RF4 — Detecção de "categoria que precisa de atenção"
Calculado em código (determinístico), com a IA explicando e priorizando:

- RF4.1 **Desvio do histórico:** para cada categoria, comparar o gasto do mês atual (projetado até o fim do mês) com a **média e o desvio-padrão dos últimos 3–6 meses**. Sinalizar quando o gasto ficar > média + 1σ **ou** > 25% acima da média (e acima de um valor mínimo absoluto, ex.: R$ 50).
- RF4.2 **Padrões anômalos:**
  - Gasto individual muito acima do típico da categoria (outlier).
  - Possível **duplicidade** (mesmo valor e estabelecimento em até 48h).
  - **Assinaturas recorrentes** detectadas (mesmo valor/estabelecimento mensal), incluindo assinaturas novas ou com aumento de preço.
  - **Frequência** anormal (ex.: delivery 3× mais vezes que a média).
- RF4.3 Cada categoria recebe um **score de atenção** (0–100) que combina desvio, tendência e anomalias. O dashboard destaca as top 1–3.
- RF4.4 **Arranque a frio:** com menos de 2 meses de histórico, usar apenas anomalias e a distribuição percentual do mês, e avisar que a análise ainda está "aprendendo".

### RF5 — Sugestões por IA
- RF5.1 **Cards no dashboard:** de 1 a 3 cards com título, diagnóstico ("Delivery está 42% acima da sua média de 4 meses"), **sugestão acionável** e **economia estimada** em R$.
- RF5.2 A IA recebe **apenas agregados e sinais** calculados (não o histórico bruto inteiro) para reduzir custo e alucinação; todo número citado precisa vir dos dados enviados.
- RF5.3 Os cards são regenerados quando há mudança relevante (novo sinal de atenção) ou no máximo 1×/dia, com cache.
- RF5.4 Feedback no card: 👍 útil / 👎 não útil / "já resolvi". Os feedbacks ajustam as próximas sugestões (o card não repete o que foi dispensado).
- RF5.5 **Resumo mensal:** no fechamento do mês (ou sob demanda), relatório com total gasto vs. meses anteriores, categorias que subiram e caíram, destaques/anomalias e 3 recomendações para o próximo mês. Fica salvo e consultável.

### RF6 — Dashboard
- Total do mês, comparação com a média e projeção até o fim do mês.
- Distribuição por categoria (barras horizontais) com indicador de atenção.
- Tendência mensal (últimos 6 meses).
- Cards de sugestão e fila de "revisar" (gastos de baixa confiança e propostas de novas categorias).

### RF7 — Autenticação e dados
- Login único via Supabase Auth (e-mail + magic link). Sem cadastro aberto: apenas o e-mail do dono é permitido.
- Exportar todos os dados em CSV/JSON.

## 6. Requisitos não-funcionais

- **Privacidade:** dados financeiros ficam no Supabase do usuário, com Row Level Security. A chave da Claude API fica só no servidor. Enviar à IA só o necessário (descrição + valor; agregados para os insights).
- **Desempenho:** categorização em < 2s (p95); dashboard em < 1s com cache dos insights.
- **Custo:** modelo leve para categorização e modelo mais capaz só para insights e resumo. Meta de **< US$ 2/mês** no uso pessoal. Regras aprendidas evitam chamadas repetidas.
- **Resiliência:** se a IA falhar, o gasto é salvo como "Outros / revisar" e reclassificado em background.
- **Acessibilidade e responsividade:** mobile-first, já que o lançamento rápido costuma acontecer no celular.

## 7. Arquitetura proposta

```
Next.js (App Router, TypeScript)
 ├─ UI: React + Tailwind + shadcn/ui + Recharts
 ├─ Server Actions / Route Handlers
 │   ├─ /api/expenses       → parse + categorize (Claude) → Supabase
 │   ├─ /api/insights       → sinais (código) → sugestões (Claude) → cache
 │   └─ /api/monthly-report → resumo mensal (Claude) → salvo
 └─ Cron (Vercel Cron / Supabase pg_cron): recálculo diário + fechamento mensal
Supabase: Postgres + Auth + RLS (+ pg_trgm para similaridade de descrições)
Claude API:
 ├─ Categorização/parse: claude-haiku-5-5 (rápido, barato, saída JSON via tool use)
 └─ Insights/resumo:     claude-sonnet-5-5
```

### Modelo de dados (inicial)

| Tabela | Campos principais |
|---|---|
| `categories` | id, name, icon, color, is_base, archived, created_by (`user`/`ai`) |
| `expenses` | id, raw_text, description, merchant, merchant_normalized, amount_cents, date, category_id, ai_confidence, ai_reason, needs_review, created_at |
| `category_corrections` | id, expense_id, from_category_id, to_category_id, raw_text, created_at |
| `merchant_rules` | id, merchant_normalized, category_id, source (`learned`/`manual`), hits |
| `category_proposals` | id, expense_id, proposed_name, status (`pending`/`accepted`/`rejected`) |
| `attention_signals` | id, month, category_id, type (`deviation`/`outlier`/`duplicate`/`subscription`/`frequency`), score, payload jsonb |
| `insights` | id, month, title, body, estimated_saving_cents, signal_ids, feedback, dismissed, created_at |
| `monthly_reports` | id, month, content jsonb, created_at |

### Pipeline de categorização
1. Normalizar o texto e extrair o estabelecimento.
2. Se houver regra em `merchant_rules`, usar a regra (confiança 1.0, sem IA).
3. Senão, chamar a Claude com as categorias ativas, os few-shots de correções parecidas e o texto. Saída estruturada: `{description, amount, date, merchant, category, confidence, reason, new_category?}`.
4. Validar a saída (valor numérico, categoria existente ou proposta) e salvar.

## 8. Fluxos principais

1. **Lançar gasto:** digitar "padaria 18,50" → prévia "Alimentação · 92%" → Enter → salvo → dashboard atualizado.
2. **Corrigir:** tocar na categoria → escolher outra → correção registrada → na 2ª correção do mesmo estabelecimento, regra criada ("Daqui pra frente, *Padaria Pão Quente* será *Restaurantes*").
3. **Aprovar nova categoria:** a fila de revisão mostra "IA sugere criar **Academia** para 'smart fit 99,90'" → Aceitar / Renomear / Recusar.
4. **Agir sobre atenção:** card "Delivery +42% vs média" → sugestão "Limite de 2 pedidos/semana economizaria ~R$ 180" → 👍 / dispensar.
5. **Fechamento do mês:** no dia 1º, o resumo do mês anterior é gerado e destacado no dashboard.

## 9. Métricas de sucesso

| Métrica | Meta MVP |
|---|---|
| Acurácia de categorização (1 − taxa de correção) | ≥ 85% no 1º mês, ≥ 90% depois |
| Tempo médio para lançar um gasto | < 10s |
| Dias com ao menos um lançamento / mês | ≥ 20 |
| Cards de sugestão marcados como úteis | ≥ 50% |
| Custo de IA mensal | < US$ 2 |

## 10. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| IA alucina números nas sugestões | Números calculados em código e enviados prontos; o prompt proíbe criar valores; validação pós-resposta |
| Proliferação de categorias | Nova categoria só com aprovação; sugestão de mesclar categorias parecidas |
| Pouco histórico no início | Modo "aprendendo" (RF4.4); usar anomalias e proporções |
| Abandono por fricção | Input único em texto livre, atalhos de teclado, PWA instalável no celular |
| Vazamento de dados financeiros | RLS, login restrito ao dono, chave da API só no servidor, mínimo de dados enviados à IA |

## 11. Roadmap

- **Fase 0 (setup):** Next.js + Supabase + Auth + schema + seed das categorias base.
- **Fase 1 (núcleo):** lançamento por texto livre, categorização com Claude, listagem/edição, fila de revisão.
- **Fase 2 (aprendizado):** correções, regras por estabelecimento, few-shot, propostas de nova categoria.
- **Fase 3 (atenção):** sinais de desvio e anomalias, score de atenção, dashboard com gráficos.
- **Fase 4 (sugestões):** cards de IA com feedback, resumo mensal, cron.
- **Pós-MVP:** import CSV/OFX, OCR de recibos, chat com a IA, orçamentos por categoria, notificações, PWA offline.

## 12. Questões em aberto

- Janela do histórico para a média: 3 ou 6 meses? (proposta: 3 até haver 6 meses de dados)
- Projeção do mês: linear por dia, ou ponderada para gastos fixos (aluguel, contas) já lançados?
- Separar **gastos fixos** de **variáveis** na análise de atenção? Atenção em gastos fixos tende a ser menos acionável.
- Hospedagem: Vercel (free tier) + Supabase (free tier) atende ao uso pessoal?

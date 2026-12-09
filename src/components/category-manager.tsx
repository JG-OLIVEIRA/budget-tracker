"use client";

import { useActionState, useState, useTransition } from "react";
import { useApi } from "./api-context";
import type { ActionResult, Category, MerchantRule } from "@/lib/types";

function ErrorText({ state }: { state: ActionResult | null }) {
  return state && !state.ok ? (
    <p role="alert" className="w-full text-sm text-margem">
      {state.error}
    </p>
  ) : null;
}

export function NewCategoryForm() {
  const { api } = useApi();
  const [state, action, pending] = useActionState(
    (prev: ActionResult | null, fd: FormData) => api.createCategory(prev, fd),
    null,
  );
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-1 flex-col">
        <span className="rotulo">Nova categoria</span>
        <input name="name" className="campo" placeholder="Academia" maxLength={60} required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Cor</span>
        <input name="color" type="color" defaultValue="#0f766e" className="campo w-14 p-1" />
      </label>
      <button className="botao" disabled={pending}>
        Criar
      </button>
      <ErrorText state={state} />
    </form>
  );
}

export function CategoryItem({
  category,
  others,
  count,
}: {
  category: Category;
  others: Category[];
  count: number;
}) {
  const [mode, setMode] = useState<"idle" | "edit" | "merge">("idle");
  const { api } = useApi();
  const [pending, start] = useTransition();
  const [editState, edit, saving] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await api.updateCategory(prev, fd);
    if (res.ok) setMode("idle");
    return res;
  }, null);
  const [mergeState, merge, merging] = useActionState(
    (prev: ActionResult | null, fd: FormData) => api.mergeCategories(prev, fd),
    null,
  );

  return (
    <li className={`border-b border-pauta py-2 last:border-b-0 ${category.archived ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="size-3 shrink-0 rounded-[3px]" style={{ background: category.color ?? "#64748b" }} />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{category.name}</span>
          <span className="text-sm text-grafite">
            {" "}
            · {count} gasto{count === 1 ? "" : "s"}
            {category.origin === "ai" && " · criada pela IA"}
            {category.archived && " · arquivada"}
          </span>
        </span>
        <span className="flex flex-wrap gap-2">
          <button className="botao-sec h-8 px-3 text-sm" onClick={() => setMode(mode === "edit" ? "idle" : "edit")}>
            Editar
          </button>
          <button className="botao-sec h-8 px-3 text-sm" onClick={() => setMode(mode === "merge" ? "idle" : "merge")}>
            Mesclar
          </button>
          <button
            className="botao-sec h-8 px-3 text-sm"
            disabled={pending}
            onClick={() => start(async () => void (await api.setCategoryArchived(category.id, !category.archived)))}
          >
            {category.archived ? "Reativar" : "Arquivar"}
          </button>
        </span>
      </div>

      {mode === "edit" && (
        <form action={edit} className="mt-2 flex flex-wrap items-end gap-2 pl-6">
          <input type="hidden" name="id" value={category.id} />
          <label className="flex flex-1 flex-col">
            <span className="rotulo">Nome</span>
            <input name="name" className="campo" defaultValue={category.name} maxLength={60} required autoFocus />
          </label>
          <label className="flex flex-col">
            <span className="rotulo">Cor</span>
            <input name="color" type="color" defaultValue={category.color ?? "#64748b"} className="campo w-14 p-1" />
          </label>
          <button className="botao" disabled={saving}>
            Salvar
          </button>
          <ErrorText state={editState} />
        </form>
      )}

      {mode === "merge" && (
        <form
          action={merge}
          className="mt-2 flex flex-wrap items-end gap-2 pl-6"
          onSubmit={(e) => {
            if (!confirm(`Mover todos os gastos de “${category.name}” e apagar esta categoria?`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="sourceId" value={category.id} />
          <label className="flex flex-1 flex-col">
            <span className="rotulo">Mover tudo de “{category.name}” para</span>
            <select name="targetId" className="campo" defaultValue="" required>
              <option value="" disabled>
                Escolha…
              </option>
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button className="botao" disabled={merging}>
            {merging ? "Mesclando…" : "Mesclar"}
          </button>
          <ErrorText state={mergeState} />
        </form>
      )}
    </li>
  );
}

export function RuleForm({ categories, rule }: { categories: Category[]; rule?: MerchantRule }) {
  const { api } = useApi();
  const [state, action, pending] = useActionState(
    (prev: ActionResult | null, fd: FormData) => api.saveRule(prev, fd),
    null,
  );
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={rule?.id ?? ""} />
      <label className="flex flex-1 flex-col">
        <span className="rotulo">Estabelecimento</span>
        <input
          name="merchant"
          className="campo"
          defaultValue={rule?.merchant_normalized}
          placeholder="ifood"
          maxLength={60}
          required
        />
      </label>
      <label className="flex flex-1 flex-col">
        <span className="rotulo">Vai para</span>
        <select name="categoryId" className="campo" defaultValue={rule?.category_id ?? ""} required>
          <option value="" disabled>
            Escolha…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button className="botao" disabled={pending}>
        {rule ? "Salvar" : "Criar regra"}
      </button>
      <ErrorText state={state} />
    </form>
  );
}

export function RuleItem({ rule, categories }: { rule: MerchantRule; categories: Category[] }) {
  const [editing, setEditing] = useState(false);
  const { api } = useApi();
  const [pending, start] = useTransition();
  const cat = categories.find((c) => c.id === rule.category_id);
  return (
    <li className="border-b border-pauta py-2 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{rule.merchant_normalized}</span> → {cat?.name ?? "?"}
          <span className="text-sm text-grafite">
            {" "}
            · {rule.source === "learned" ? "aprendida" : "manual"} · usada {rule.hits}×
          </span>
        </span>
        <button className="botao-sec h-8 px-3 text-sm" onClick={() => setEditing((v) => !v)}>
          Editar
        </button>
        <button
          className="botao-sec h-8 px-3 text-sm"
          disabled={pending}
          onClick={() => start(async () => void (await api.deleteRule(rule.id)))}
        >
          Remover
        </button>
      </div>
      {editing && (
        <div className="mt-2 pl-2">
          <RuleForm categories={categories.filter((c) => !c.archived)} rule={rule} />
        </div>
      )}
    </li>
  );
}

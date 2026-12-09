/** Erro de carga com uma dica quando a causa provável é migration não aplicada. */
export function LoadError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  const missingMigration = /incomes|payment_method|similar_corrections|does not exist|schema cache/i.test(message);
  const permission = /permission denied/i.test(message);
  return (
    <div role="alert" className="cartao border-l-[3px] border-l-alerta">
      <p className="font-semibold text-alerta">{message}</p>
      {missingMigration && (
        <p className="text-sm">
          O banco ainda não tem as tabelas novas. Rode no SQL Editor do Supabase o arquivo{" "}
          <code>supabase/migrations/20261209010000_incomes_and_learning.sql</code> e recarregue.
        </p>
      )}
      {permission && (
        <p className="text-sm">
          Falta permissão nas tabelas. Rode no SQL Editor o arquivo{" "}
          <code>supabase/migrations/20261209000000_grant_data_api.sql</code> e recarregue.
        </p>
      )}
    </div>
  );
}

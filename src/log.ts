/**
 * Log mínimo da casa: só o nome da tool e o status.
 *
 * CEP/CNPJ são dados públicos, mas argumentos nunca vão para o log —
 * a regra vale para tudo que passa pelas tools. Escreve em `stderr`
 * porque `stdout` é o fio do transporte stdio.
 */
export function logTool(tool: string, status: "ok" | "erro"): void {
  console.error(`[brasil-mcp] tool=${tool} status=${status}`);
}

import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * Erro de uma API pública (ViaCEP, BrasilAPI ou BCB): a tool nunca
 * estoura exceção sem contexto — o erro vira um resultado estruturado
 * `{erro, detalhe}` com `isError: true`, como manda o contrato.
 */
export function errorResult(erro: string, detalhe: string): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({ erro, detalhe }, null, 2),
      },
    ],
    isError: true,
  };
}

/**
 * Resultado de sucesso: o mesmo dado vai em texto (para qualquer
 * cliente) e em `structuredContent` (para clientes que leem o JSON
 * tipado, validado contra o `outputSchema` da tool).
 */
export function okResult(data: Record<string, unknown>): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
    structuredContent: data,
  };
}

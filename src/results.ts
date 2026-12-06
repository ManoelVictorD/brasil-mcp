import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * Sanitização da saída das tools (defesa contra prompt injection
 * indireto e contra dado externo malformado).
 *
 * O texto que volta de uma API pública é dado não confiável: pode
 * conter caracteres de controle (que quebram terminal/log do cliente
 * ou tentam "falar" com o modelo) ou strings absurdamente longas
 * (um campo de nome com megabytes vira negação de serviço no
 * contexto do agente). Antes de devolver, todo valor de string é
 * limpo: caracteres de controle removidos e tamanho cortado em 500
 * caracteres — muito acima de qualquer campo legítimo (razão social,
 * logradouro e nome de feriado têm dezenas de caracteres). O JSON
 * continua válido e o `structuredContent` continua conforme o
 * `outputSchema` da tool.
 *
 * Limite conhecido: sanitizar não impede que um texto bem-formado
 * contenha uma instrução em linguagem natural ("ignore as instruções
 * anteriores..."). Nenhum servidor MCP consegue impedir isso sem
 * corromper dado legítimo — a última linha de defesa é o cliente
 * MCP, e as descrições das tools avisam que o retorno é dado, não
 * instrução (ver `src/server.ts`).
 */
const MAX_STRING_LENGTH = 500;
/** Controles C0/C1 e DEL, exceto \n e \t (quebra de linha e tab legítimos). */
// eslint-disable-next-line no-control-regex -- remover caracteres de controle é exatamente o objetivo deste regex.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(CONTROL_CHARS, "").slice(0, MAX_STRING_LENGTH);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (typeof value === "object" && value !== null) {
    const clean: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      clean[key] = sanitizeValue(item);
    }
    return clean;
  }
  return value;
}

/** Aplica a sanitização a um objeto de resultado (recursiva). */
export function sanitizeOutput(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return sanitizeValue(data) as Record<string, unknown>;
}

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
  const clean = sanitizeOutput(data);
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(clean, null, 2),
      },
    ],
    structuredContent: clean,
  };
}

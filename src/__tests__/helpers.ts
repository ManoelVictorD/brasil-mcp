import type { CallToolResult } from "@modelcontextprotocol/server";

/** Resposta HTTP JSON mockada para o `fetch` global. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Extrai e parseia o texto JSON do resultado de uma tool. */
export function resultJson(result: CallToolResult): Record<string, unknown> {
  const first = result.content[0];
  if (first === undefined || !("text" in first)) {
    throw new Error("Resultado da tool sem conteúdo de texto");
  }
  return JSON.parse(first.text) as Record<string, unknown>;
}

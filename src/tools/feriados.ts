import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
import { errorResult, okResult } from "../results.js";

/**
 * feriados_nacionais — feriados nacionais de um ano via BrasilAPI (sem chave).
 * Fonte: https://brasilapi.com.br
 *
 * A BrasilAPI responde HTTP 404 para ano fora do intervalo suportado.
 * O campo `type` vem como "national" (todos os itens desta tool são
 * nacionais por definição); o retorno traduz os nomes dos campos para
 * pt-BR, como manda o contrato da tool.
 */

export const feriadosInputSchema = z.object({
  ano: z
    .number()
    .int("O ano deve ser um número inteiro.")
    .min(1900, "O ano deve ser 1900 ou posterior.")
    .max(2100, "O ano deve ser 2100 ou anterior."),
});

const feriadoSchema = z.object({
  data: z.string(),
  nome: z.string(),
  tipo: z.string(),
});

export const feriadosOutputSchema = z.object({
  ano: z.number(),
  feriados: z.array(feriadoSchema),
});

export type FeriadosResult = z.infer<typeof feriadosOutputSchema>;

const brasilApiFeriadosSchema = z.array(
  z.looseObject({
    date: z.string(),
    name: z.string(),
    type: z.string(),
  }),
);

/** Núcleo da tool, testável sem MCP (o `fetch` global é mockado nos testes). */
export async function feriadosNacionais(ano: number): Promise<FeriadosResult> {
  const cacheKey = `feriados:${String(ano)}`;
  const cached = cache.get(cacheKey) as FeriadosResult | undefined;
  if (cached !== undefined) return cached;

  const data = await fetchJson(
    `https://brasilapi.com.br/api/feriados/v1/${String(ano)}`,
    brasilApiFeriadosSchema,
    "BrasilAPI",
  );
  const result: FeriadosResult = {
    ano,
    feriados: data.map((item) => ({
      data: item.date,
      nome: item.name,
      tipo: item.type,
    })),
  };
  cache.set(cacheKey, result);
  return result;
}

export async function feriadosNacionaisHandler(args: {
  ano: number;
}): Promise<CallToolResult> {
  try {
    const result = await feriadosNacionais(args.ano);
    logTool("feriados_nacionais", "ok");
    return okResult(result);
  } catch (error) {
    logTool("feriados_nacionais", "erro");
    if (error instanceof UpstreamError && error.status === 404) {
      return errorResult(
        "ano_sem_feriados",
        `A BrasilAPI não tem feriados para o ano ${String(args.ano)}.`,
      );
    }
    return errorResult(
      "api_publica_indisponivel",
      error instanceof Error
        ? error.message
        : "Falha ao consultar os feriados.",
    );
  }
}

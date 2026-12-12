import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache, coalesce } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
import { rateLimitExceeded } from "../rateLimit.js";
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

const brasilApiFeriadosSchema = z
  .array(
    z.looseObject({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      name: z.string().min(1).max(200),
      type: z.string().min(1).max(50),
    }),
  )
  .max(40);

/** Núcleo da tool, testável sem MCP (o `fetch` global é mockado nos testes). */
export async function feriadosNacionais(ano: number): Promise<FeriadosResult> {
  const cacheKey = `feriados:${String(ano)}`;
  const cached = cache.get(cacheKey) as FeriadosResult | undefined;
  if (cached !== undefined) return cached;
  return coalesce(cacheKey, () => fetchFeriados(ano, cacheKey));
}

async function fetchFeriados(ano: number, cacheKey: string): Promise<FeriadosResult> {

  const data = await fetchJson(
    `https://brasilapi.com.br/api/feriados/v1/${String(ano)}`,
    brasilApiFeriadosSchema,
    "BrasilAPI",
  );
  for (const item of data) {
    const [y, m, d] = item.date.split("-").map(Number);
    const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
    if (y !== ano || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (m ?? 1) - 1 || dt.getUTCDate() !== d) {
      throw new UpstreamError("BrasilAPI devolveu um formato inesperado");
    }
  }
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
  // Defesa em profundidade: revalida no handler (ver cep.ts).
  const parsed = feriadosInputSchema.safeParse(args);
  if (!parsed.success) {
    logTool("feriados_nacionais", "erro");
    return errorResult(
      "entrada_invalida",
      "O ano deve ser um número inteiro entre 1900 e 2100.",
    );
  }
  const limited = rateLimitExceeded("feriados_nacionais");
  if (limited !== null) {
    logTool("feriados_nacionais", "erro");
    return limited;
  }
  try {
    const result = await feriadosNacionais(parsed.data.ano);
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

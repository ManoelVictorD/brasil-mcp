import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
import { errorResult, okResult } from "../results.js";

/**
 * cambio_bcb — cotação PTAX do Banco Central (API Olinda, sem chave).
 * Fonte: https://olinda.bcb.gov.br/olinda/servico/PTAX
 *
 * O BCB publica vários boletins por dia (Abertura, Intermediário,
 * Fechamento): a tool devolve o último boletim do dia. Em fim de
 * semana e feriado não há cotação — a tool volta no tempo até 7 dias
 * para achar o último dia útil com cotação e devolve a data efetiva
 * no campo `data` (com a data pedida em `data_solicitada` quando
 * diferir), em vez de devolver erro por um domingo.
 */

export const cambioInputSchema = z.object({
  moeda: z.enum(["USD", "EUR", "GBP"]),
  data: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      "A data deve estar no formato AAAA-MM-DD (ex.: 2026-12-04).",
    )
    .optional()
    .describe("Data da cotação (AAAA-MM-DD). Sem ela, usa o dia de hoje (Brasília)."),
});

export const cambioOutputSchema = z.object({
  moeda: z.enum(["USD", "EUR", "GBP"]),
  data: z.string(),
  cotacao_compra: z.number(),
  cotacao_venda: z.number(),
  data_solicitada: z.string().optional(),
});

export type CambioResult = z.infer<typeof cambioOutputSchema>;

const bcbSchema = z.looseObject({
  value: z.array(
    z.looseObject({
      cotacaoCompra: z.number(),
      cotacaoVenda: z.number(),
      dataHoraCotacao: z.string(),
    }),
  ),
});

/** Hoje no fuso de Brasília, no formato AAAA-MM-DD. */
export function todayBrasilia(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

/** AAAA-MM-DD → MM-DD-AAAA, o formato que a API Olinda espera. */
function toBcbDate(isoDate: string): string {
  return `${isoDate.slice(5, 7)}-${isoDate.slice(8, 10)}-${isoDate.slice(0, 4)}`;
}

/** AAAA-MM-DD de N dias antes de `isoDate`. */
function daysBefore(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00-03:00`);
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

const MAX_LOOKBACK_DAYS = 7;

/** Núcleo da tool, testável sem MCP (o `fetch` global é mockado nos testes). */
export async function cambioBcb(args: {
  moeda: "USD" | "EUR" | "GBP";
  data?: string | undefined;
}): Promise<CambioResult> {
  const requested = args.data ?? todayBrasilia();
  const cacheKey = `cambio:${args.moeda}:${requested}`;
  const cached = cache.get(cacheKey) as CambioResult | undefined;
  if (cached !== undefined) return cached;

  for (let back = 0; back <= MAX_LOOKBACK_DAYS; back++) {
    const day = daysBefore(requested, back);
    const url =
      "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/" +
      `CotacaoMoedaDia(moeda=@moeda,dataCotacao=@dataCotacao)` +
      `?@moeda='${args.moeda}'&@dataCotacao='${toBcbDate(day)}'&$format=json`;
    const data = await fetchJson(url, bcbSchema, "BCB");
    const quotes = data.value;
    if (quotes.length === 0) continue;
    // Último boletim do dia (Fechamento, quando existe).
    const last = quotes[quotes.length - 1];
    if (last === undefined) continue;
    const result: CambioResult = {
      moeda: args.moeda,
      data: day,
      cotacao_compra: last.cotacaoCompra,
      cotacao_venda: last.cotacaoVenda,
      ...(day !== requested ? { data_solicitada: requested } : {}),
    };
    cache.set(cacheKey, result);
    return result;
  }
  throw new UpstreamError(
    `BCB sem cotação para ${args.moeda} nos últimos ${String(MAX_LOOKBACK_DAYS + 1)} dias`,
  );
}

export async function cambioBcbHandler(args: {
  moeda: "USD" | "EUR" | "GBP";
  data?: string | undefined;
}): Promise<CallToolResult> {
  try {
    const result = await cambioBcb(args);
    logTool("cambio_bcb", "ok");
    return okResult(result);
  } catch (error) {
    logTool("cambio_bcb", "erro");
    return errorResult(
      "api_publica_indisponivel",
      error instanceof Error ? error.message : "Falha ao consultar o câmbio.",
    );
  }
}

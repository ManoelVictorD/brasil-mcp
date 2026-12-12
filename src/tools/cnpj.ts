import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache, coalesce } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
import { rateLimitExceeded } from "../rateLimit.js";
import { errorResult, okResult } from "../results.js";

/**
 * consulta_cnpj — dados cadastrais de um CNPJ via BrasilAPI (sem chave).
 * Fonte: https://brasilapi.com.br
 *
 * A BrasilAPI responde HTTP 404 quando o CNPJ não existe e 429 quando
 * o limite de uso é atingido. A resposta traz muito mais campos do que
 * a tool devolve (sócios, QSA, endereço completo): o contrato da tool
 * é mínimo de propósito — nenhum dado além do pedido sai daqui.
 */

export const cnpjInputSchema = z.object({
  // z.coerce: ver o comentário em cep.ts — alguns clientes enviam número.
  // `.max(14)`: entrada gigante é rejeitada antes do regex (falha rápida).
  cnpj: z
    .union([z.string(), z.number().int().nonnegative()])
    .transform((v) => String(v))
    .max(14, "CNPJ deve ter exatamente 14 dígitos, sem pontuação.")
    .regex(/^\d{14}$/, "CNPJ deve ter exatamente 14 dígitos, sem pontuação."),
});

export const cnpjOutputSchema = z.object({
  cnpj: z.string(),
  razao_social: z.string(),
  nome_fantasia: z.string(),
  situacao: z.string(),
  municipio: z.string(),
  uf: z.string(),
  cnae: z.number(),
  cnae_descricao: z.string(),
});

export type CnpjResult = z.infer<typeof cnpjOutputSchema>;

const brasilApiCnpjSchema = z.looseObject({
  cnpj: z.string(),
  razao_social: z.string(),
  nome_fantasia: z.string().nullable(),
  descricao_situacao_cadastral: z.string(),
  municipio: z.string(),
  uf: z.string(),
  cnae_fiscal: z.number(),
  cnae_fiscal_descricao: z.string(),
});

/** Núcleo da tool, testável sem MCP (o `fetch` global é mockado nos testes). */
export async function consultaCnpj(cnpj: string): Promise<CnpjResult> {
  const cacheKey = `cnpj:${cnpj}`;
  const cached = cache.get(cacheKey) as CnpjResult | undefined;
  if (cached !== undefined) return cached;
  return coalesce(cacheKey, () => fetchCnpj(cnpj, cacheKey));
}

async function fetchCnpj(cnpj: string, cacheKey: string): Promise<CnpjResult> {

  const data = await fetchJson(
    `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
    brasilApiCnpjSchema,
    "BrasilAPI",
  );
  if (data.cnpj.replace(/\D/g, "") !== cnpj || !/^[A-Z]{2}$/.test(data.uf)) {
    throw new UpstreamError("BrasilAPI devolveu um formato inesperado");
  }
  const result: CnpjResult = {
    cnpj: data.cnpj.replace(/\D/g, ""),
    razao_social: data.razao_social,
    nome_fantasia: data.nome_fantasia ?? "",
    situacao: data.descricao_situacao_cadastral,
    municipio: data.municipio,
    uf: data.uf,
    cnae: data.cnae_fiscal,
    cnae_descricao: data.cnae_fiscal_descricao,
  };
  cache.set(cacheKey, result);
  return result;
}

export async function consultaCnpjHandler(args: {
  cnpj: string;
}): Promise<CallToolResult> {
  // Defesa em profundidade: revalida no handler (ver cep.ts).
  const parsed = cnpjInputSchema.safeParse(args);
  if (!parsed.success) {
    logTool("consulta_cnpj", "erro");
    return errorResult(
      "entrada_invalida",
      "CNPJ deve ter exatamente 14 dígitos, sem pontuação.",
    );
  }
  const limited = rateLimitExceeded("consulta_cnpj");
  if (limited !== null) {
    logTool("consulta_cnpj", "erro");
    return limited;
  }
  try {
    const result = await consultaCnpj(parsed.data.cnpj);
    logTool("consulta_cnpj", "ok");
    return okResult(result);
  } catch (error) {
    logTool("consulta_cnpj", "erro");
    if (error instanceof UpstreamError && error.status === 404) {
      return errorResult(
        "cnpj_nao_encontrado",
        `Nenhuma empresa encontrada para o CNPJ ${args.cnpj}.`,
      );
    }
    if (error instanceof UpstreamError && error.status === 429) {
      return errorResult(
        "limite_api_publica",
        "A BrasilAPI atingiu o limite de consultas. Tente novamente em alguns minutos.",
      );
    }
    return errorResult(
      "api_publica_indisponivel",
      error instanceof Error ? error.message : "Falha ao consultar o CNPJ.",
    );
  }
}

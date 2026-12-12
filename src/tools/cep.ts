import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache, coalesce } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
import { rateLimitExceeded } from "../rateLimit.js";
import { errorResult, okResult } from "../results.js";

/**
 * consulta_cep — endereço de um CEP via ViaCEP (API pública, sem chave).
 * Fonte: https://viacep.com.br
 *
 * ViaCEP responde `{erro: true}` para CEP inexistente e HTTP 400 para
 * CEP malformado (o esquema Zod já barra antes: 8 dígitos exatos).
 */

export const cepInputSchema = z.object({
  // z.coerce: alguns clientes MCP enviam o CEP como número (JSON sem aspas);
  // a coerção normaliza para string e o regex valida os 8 dígitos.
  // `.max(8)`: entrada gigante é rejeitada antes do regex (falha rápida).
  cep: z
    .union([z.string(), z.number().int().nonnegative()])
    .transform((v) => String(v))
    .max(8, "CEP deve ter exatamente 8 dígitos, sem traço ou espaço.")
    .regex(/^\d{8}$/, "CEP deve ter exatamente 8 dígitos, sem traço ou espaço."),
});

export const cepOutputSchema = z.object({
  cep: z.string(),
  logradouro: z.string(),
  bairro: z.string(),
  cidade: z.string(),
  uf: z.string(),
  ibge: z.string(),
});

export type CepResult = z.infer<typeof cepOutputSchema>;

const viaCepSchema = z.looseObject({
  cep: z.string().optional(),
  logradouro: z.string().optional(),
  bairro: z.string().optional(),
  localidade: z.string().optional(),
  uf: z.string().optional(),
  ibge: z.string().optional(),
  // A ViaCEP é inconsistente: CEP inexistente vem como `"erro": "true"`
  // (string), não booleano. Aceitar os dois formatos.
  erro: z.union([z.boolean(), z.string()]).optional(),
});

/** Núcleo da tool, testável sem MCP (o `fetch` global é mockado nos testes). */
export async function consultaCep(cep: string): Promise<CepResult> {
  const cacheKey = `cep:${cep}`;
  const cached = cache.get(cacheKey) as CepResult | undefined;
  if (cached !== undefined) return cached;
  return coalesce(cacheKey, () => fetchCep(cep, cacheKey));
}

async function fetchCep(cep: string, cacheKey: string): Promise<CepResult> {

  const data = await fetchJson(
    `https://viacep.com.br/ws/${cep}/json/`,
    viaCepSchema,
    "ViaCEP",
  );
  if (data.erro === true || data.erro === "true") {
    throw new UpstreamError(`CEP ${cep} não encontrado`, 404);
  }
  // Sem `erro: true`, todos os campos de endereço são obrigatórios:
  // se faltar algum, o formato mudou e a resposta é rejeitada.
  if (
    data.cep === undefined ||
    data.logradouro === undefined ||
    data.bairro === undefined ||
    data.localidade === undefined ||
    data.uf === undefined ||
    data.ibge === undefined
  ) {
    throw new UpstreamError("ViaCEP devolveu um formato inesperado");
  }
  // Eco do identificador: upstream trocado não devolve outro CEP como verdade.
  if (data.cep.replace(/\D/g, "") !== cep || !/^[A-Z]{2}$/.test(data.uf) || !/^\d+$/.test(data.ibge)) {
    throw new UpstreamError("ViaCEP devolveu um formato inesperado");
  }
  const result: CepResult = {
    cep: data.cep.replace(/\D/g, ""),
    logradouro: data.logradouro,
    bairro: data.bairro,
    cidade: data.localidade,
    uf: data.uf,
    ibge: data.ibge,
  };
  cache.set(cacheKey, result);
  return result;
}

export async function consultaCepHandler(args: {
  cep: string;
}): Promise<CallToolResult> {
  // Defesa em profundidade: o SDK já valida o inputSchema antes de
  // chamar o handler, mas o handler revalida — se um transporte
  // futuro (ou um chamador direto) pular a validação do SDK, a entrada
  // inválida ainda é barrada aqui, sem tocar na rede.
  const parsed = cepInputSchema.safeParse(args);
  if (!parsed.success) {
    logTool("consulta_cep", "erro");
    return errorResult(
      "entrada_invalida",
      "CEP deve ter exatamente 8 dígitos, sem traço ou espaço.",
    );
  }
  const limited = rateLimitExceeded("consulta_cep");
  if (limited !== null) {
    logTool("consulta_cep", "erro");
    return limited;
  }
  try {
    const result = await consultaCep(parsed.data.cep);
    logTool("consulta_cep", "ok");
    return okResult(result);
  } catch (error) {
    logTool("consulta_cep", "erro");
    if (error instanceof UpstreamError && error.status === 404) {
      return errorResult(
        "cep_nao_encontrado",
        `Nenhum endereço encontrado para o CEP ${args.cep}.`,
      );
    }
    return errorResult(
      "api_publica_indisponivel",
      error instanceof Error ? error.message : "Falha ao consultar o CEP.",
    );
  }
}

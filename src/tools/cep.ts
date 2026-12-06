import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { cache } from "../cache.js";
import { fetchJson, UpstreamError } from "../fetchJson.js";
import { logTool } from "../log.js";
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
  cep: z
    .coerce.string()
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
  try {
    const result = await consultaCep(args.cep);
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

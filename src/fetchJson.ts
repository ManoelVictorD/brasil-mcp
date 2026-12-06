import { z } from "zod";

/**
 * Cliente HTTP das tools: `fetch` nativo (Node 20+) com timeout de
 * 5 segundos, 1 retry com backoff e validação Zod da resposta.
 *
 * A saída de uma API pública é dado não confiável: se o formato mudar,
 * a resposta é rejeitada aqui — a tool nunca devolve dado fora do
 * formato para o agente.
 */

export const FETCH_TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 2; // 1 tentativa + 1 retry
const RETRY_DELAY_MS = 500;

/** Falha ao falar com a API pública (rede, timeout, HTTP ou formato). */
export class UpstreamError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * GET em `url` e valida o JSON contra `schema`.
 * `label` identifica a API nas mensagens de erro (ex.: "ViaCEP").
 *
 * Retentativa: só em erro de rede/timeout ou HTTP 5xx. HTTP 4xx
 * (ex.: CNPJ inexistente → 404) não é retentado.
 */
export async function fetchJson<T>(
  url: string,
  schema: z.ZodType<T>,
  label: string,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          "User-Agent": "brasil-mcp/1.0.0 (https://github.com/ManoelVictorD/brasil-mcp)",
        },
      });
      if (!response.ok) {
        if (response.status >= 500 && attempt < MAX_ATTEMPTS) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        throw new UpstreamError(
          `${label} respondeu HTTP ${String(response.status)}`,
          response.status,
        );
      }
      const data: unknown = await response.json();
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        throw new UpstreamError(
          `${label} devolveu um formato inesperado`,
        );
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      if (attempt < MAX_ATTEMPTS) {
        // Erro transitório (rede, timeout, 5xx já tratado acima):
        // 1 retry com backoff antes de desistir.
        lastError = error;
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new UpstreamError(`${label}: tempo esgotado (5 s)`);
      }
      throw new UpstreamError(
        `${label}: falha de rede — ${error instanceof Error ? error.message : "erro desconhecido"}`,
      );
    }
  }
  // Inalcançável: o loop sempre retorna ou lança.
  throw lastError as Error;
}

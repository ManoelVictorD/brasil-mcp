import { z } from "zod";

/**
 * Cliente HTTP das tools: `fetch` nativo (Node 20+) com timeout de
 * 5 segundos, 1 retry com backoff, teto de 1 MB na resposta e
 * validação Zod da resposta.
 *
 * A saída de uma API pública é dado não confiável: se o formato mudar,
 * a resposta é rejeitada aqui — a tool nunca devolve dado fora do
 * formato para o agente.
 */

export const FETCH_TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 2; // 1 tentativa + 1 retry
const RETRY_DELAY_MS = 500;

/**
 * Teto da resposta de uma API pública: 1 MB. Sem teto, uma API
 * comprometida (ou um bug que devolva um dump gigante) pode estourar
 * a memória do processo — e o JSON iria inteiro para o contexto do
 * agente. Respostas legítimas aqui têm poucos KB (CEP, CNPJ, feriados
 * e PTAX). A leitura é por streaming: o corpo é descartado assim que
 * passa do teto, sem acumular tudo em memória primeiro.
 */
export const MAX_RESPONSE_BYTES = 1_000_000;

/** Hosts upstream permitidos (SSRF: redirect/API comprometida não leva a destino interno). */
export const ALLOWED_UPSTREAM_HOSTS = new Set([
  "viacep.com.br",
  "brasilapi.com.br",
  "olinda.bcb.gov.br",
]);

function assertAllowedUrl(url: string, label: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new UpstreamError(`${label}: URL inválida`);
  }
  if (parsed.protocol !== "https:" || !ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname)) {
    throw new UpstreamError(`${label}: destino não permitido`);
  }
}

/** Lê o corpo da resposta como texto, abortando acima do teto. */
async function readBodyWithLimit(
  response: Response,
  label: string,
): Promise<string> {
  const body = response.body;
  if (body === null) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (;;) {
    // O `getReader()` do undici não traz o tipo `ReadableStreamReadResult`
    // no `lib` deste projeto — a asserção explícita restaura o tipo.
    const chunk = (await reader.read()) as {
      done: boolean;
      value: Uint8Array | undefined;
    };
    if (chunk.done) break;
    const value = chunk.value;
    if (value === undefined) break; // done=false sempre traz value.
    bytes += value.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new UpstreamError(
        `${label} devolveu uma resposta grande demais`,
      );
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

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
  assertAllowedUrl(url, label);
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        // Redirect nunca é seguido: 302 para 169.254.169.254/127.0.0.1
        // vira erro, não busca interna (auditoria 12/12).
        redirect: "error",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          "User-Agent": "brasil-mcp/1.0.0 (https://github.com/ManoelVictorD/brasil-mcp)",
        },
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status >= 500 && attempt < MAX_ATTEMPTS) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        throw new UpstreamError(
          `${label} respondeu HTTP ${String(response.status)}`,
          response.status,
        );
      }
      const text = await readBodyWithLimit(response, label);
      let data: unknown;
      try {
        data = JSON.parse(text) as unknown;
      } catch {
        throw new UpstreamError(`${label} devolveu um JSON inválido`);
      }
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
      // Sem ecoar error.message cru (pode conter host/IP interno resolvido).
      throw new UpstreamError(`${label}: falha de rede ao consultar a API pública`);
    }
  }
  // Inalcançável: o loop sempre retorna ou lança.
  throw lastError as Error;
}

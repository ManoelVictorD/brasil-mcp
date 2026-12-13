#!/usr/bin/env node
import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  toNodeHandler,
  type NodeIncomingMessageLike,
} from "@modelcontextprotocol/node";
import { createServer } from "./server.js";
import { SERVER_NAME, VERSION } from "./version.js";

/**
 * Transporte Streamable HTTP (remoto, `/mcp`): o mesmo servidor MCP
 * servido por HTTP, sem estado e sem autenticação na v1.
 *
 * ATENÇÃO — uso local ou rede confiável apenas. Sem auth, qualquer um
 * que alcance a porta pode chamar as 5 tools (que são só leitura de
 * dados públicos, mas o acesso irrestrito não deve ser exposto na
 * internet). Por isso o servidor escuta em 127.0.0.1 por padrão; para
 * ouvir em outra interface, defina HOST explicitamente. Auth é uma
 * evolução documentada (ver docs/architecture.md).
 *
 * Camadas de segurança deste transporte (além das tools):
 * - Security headers em TODAS as respostas (abaixo).
 * - Sem CORS: nenhum `Access-Control-Allow-Origin` é emitido — um site
 *   qualquer não pode ler as respostas deste servidor.
 * - Origem restrita: requisição com header `Origin` de outro host que
 *   não localhost/127.0.0.1/[::1] é rejeitada (403). Isso barra o
 *   cenário clássico de um site malicioso chamando o servidor local
 *   a partir do navegador do usuário (CSRF/DNS rebinding contra
 *   localhost). Clientes MCP legítimos (curl, Claude Code, Inspector)
 *   não enviam `Origin` — e os que enviam, enviam localhost.
 * - Host restrito (A55): com escuta em loopback (padrão), o header
 *   `Host` precisa ser localhost/127.0.0.1/[::1] (qualquer porta) —
 *   DNS rebinding com Host estranho é rejeitado (403) mesmo sem
 *   `Origin`. `ALLOWED_HOSTS` (lista separada por vírgula, sem porta)
 *   define a allowlist explicitamente; com HOST específico, ele entra
 *   na lista junto do loopback. HOST curinga (0.0.0.0/::) sem
 *   ALLOWED_HOSTS aceita qualquer Host: exposição explícita do
 *   operador, que deve declarar ALLOWED_HOSTS ao publicar atrás de
 *   um nome próprio.
 * - Rate limiting por IP: 600 requisições por minuto por IP (429 com
 *   `Retry-After` ao exceder). As tools têm ainda o próprio limite
 *   (ver `src/rateLimit.ts`).
 * - Teto de corpo: 1 MB contado no stream (chunked também), com
 *   timeout total de leitura de 10 s (drip lento não segura a
 *   conexão). O corpo é parseado aqui e entregue ao handler do SDK
 *   pela API própria dele (`parsedBody`) — replay sintético de
 *   IncomingMessage quebrava a resposta (auditoria 13/12).
 * - HSTS: N/A — o transporte é HTTP puro em localhost; não há TLS
 *   próprio aqui (as chamadas às APIs públicas são HTTPS).
 */

function readPort(): number {
  const raw = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(raw) || raw <= 0 || raw > 65535) return 3000;
  return raw;
}

const PORT = readPort();
const HOST = process.env.HOST ?? "127.0.0.1";

/** Teto do corpo da requisição (o JSON-RPC do MCP é pequeno). */
const MAX_REQUEST_BYTES = 1_000_000;
/** Timeout total de leitura do corpo (anti drip lento). */
const BODY_READ_TIMEOUT_MS = 10_000;
/** Rate limit HTTP por IP: chamadas por janela de 60 s. */
const HTTP_RATE_LIMIT_WINDOW_MS = 60_000;
const HTTP_RATE_LIMIT_MAX_CALLS = 600;
const MAX_TRACKED_IPS = 10_000;

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Allowlist de Host (sem porta), ou null = qualquer Host (só com HOST
 * curinga explícito e sem ALLOWED_HOSTS — ver comentário no topo).
 */
export function allowedHostnames(
  host: string = HOST,
  allowedHostsEnv: string | undefined = process.env.ALLOWED_HOSTS,
): Set<string> | null {
  if (allowedHostsEnv !== undefined && allowedHostsEnv.trim() !== "") {
    return new Set(
      allowedHostsEnv
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    );
  }
  if (host === "0.0.0.0" || host === "::") return null;
  const allowed = new Set(LOOPBACK_HOSTNAMES);
  allowed.add(host.toLowerCase());
  return allowed;
}

/** Hostname do header Host (sem porta); null se ausente/inválido. */
function hostHeaderHostname(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isHostAllowed(
  hostHeader: string | undefined,
  allowed: Set<string> | null,
): boolean {
  if (allowed === null) return true;
  const hostname = hostHeaderHostname(hostHeader);
  if (hostname === null) return false;
  // URL normaliza [::1] para [::1]; aceita também a forma sem colchetes.
  return allowed.has(hostname) || allowed.has(hostname.replace(/^\[(.*)\]$/, "$1"));
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'",
  );
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  retryAfterSeconds?: number,
): void {
  setSecurityHeaders(res);
  if (retryAfterSeconds !== undefined) {
    res.setHeader("Retry-After", String(retryAfterSeconds));
  }
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/** Origem do header `Origin` é o próprio host local? */
function isLocalOrigin(origin: string): boolean {
  let hostname: string;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    return false;
  }
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]"
  );
}

type BodyResult =
  | { kind: "ok"; body: Buffer }
  | { kind: "too-large" }
  | { kind: "timeout" }
  | { kind: "error" };

/**
 * Lê o corpo contando bytes (chunked também), com timeout total:
 * drip lento é cortado em BODY_READ_TIMEOUT_MS em vez de segurar a
 * conexão indefinidamente.
 */
export function readBodyCapped(
  req: IncomingMessage,
  timeoutMs: number = BODY_READ_TIMEOUT_MS,
): Promise<BodyResult> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const finish = (result: BodyResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(result);
    };
    const timer = setTimeout(() => {
      finish({ kind: "timeout" });
      req.destroy();
    }, timeoutMs);
    timer.unref();
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_REQUEST_BYTES) {
        finish({ kind: "too-large" });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => { finish({ kind: "ok", body: Buffer.concat(chunks) }); });
    req.on("error", () => { finish({ kind: "error" }); });
    req.on("aborted", () => { finish({ kind: "error" }); });
  });
}

/** Cria o servidor HTTP (sem escutar) — testável de ponta a ponta. */
export function createBrasilHttpServer(): Server {
  /** Timestamps das requisições recentes, por IP. */
  const requestsByIp = new Map<string, number[]>();
  const allowedHosts = allowedHostnames();

  /** Rate limit por IP: `true` quando a requisição cabe no limite. */
  function checkIpRateLimit(ip: string): {
    allowed: boolean;
    retryAfterSeconds: number;
  } {
    const now = Date.now();
    const windowStart = now - HTTP_RATE_LIMIT_WINDOW_MS;
    // Poda IPs expirados e teto de chaves (IPv6 rotativo não cresce sem fim).
    if (!requestsByIp.has(ip) && requestsByIp.size >= MAX_TRACKED_IPS) {
      for (const [key, times] of requestsByIp) {
        if ((times[times.length - 1] ?? 0) <= windowStart) requestsByIp.delete(key);
      }
      if (requestsByIp.size >= MAX_TRACKED_IPS) {
        return { allowed: false, retryAfterSeconds: 60 };
      }
    }
    const previous = requestsByIp.get(ip) ?? [];
    const recent = previous.filter((t) => t > windowStart);
    if (recent.length >= HTTP_RATE_LIMIT_MAX_CALLS) {
      const oldest = recent[0] ?? now;
      requestsByIp.set(ip, recent);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldest + HTTP_RATE_LIMIT_WINDOW_MS - now) / 1000),
        ),
      };
    }
    recent.push(now);
    requestsByIp.set(ip, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const handler = createMcpHandler(() => createServer(), {
    onerror: (error) => {
      console.error(`[brasil-mcp] erro no handler HTTP: ${error.message}`);
    },
  });
  const nodeHandler = toNodeHandler(handler);

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = req.socket.remoteAddress ?? "desconhecido";

    // Host validation (A55) antes de tudo: DNS rebinding morre aqui.
    if (!isHostAllowed(req.headers.host, allowedHosts)) {
      sendJson(res, 403, { erro: "host_nao_permitido" });
      req.destroy();
      return;
    }

    const contentLength = Number(req.headers["content-length"] ?? 0);
    if (Number.isInteger(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      sendJson(res, 413, { erro: "corpo_grande_demais" });
      req.destroy();
      return;
    }

    const ipLimit = checkIpRateLimit(ip);
    if (!ipLimit.allowed) {
      sendJson(
        res,
        429,
        { erro: "limite_de_requisicoes" },
        ipLimit.retryAfterSeconds,
      );
      return;
    }

    let url: URL;
    try {
      url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
    } catch {
      sendJson(res, 400, { erro: "requisicao_invalida" });
      return;
    }
    if (url.pathname === "/mcp") {
      // Origem restrita (ver o comentário no topo do arquivo).
      const origin = req.headers.origin;
      if (origin !== undefined && !isLocalOrigin(origin)) {
        sendJson(res, 403, { erro: "origem_nao_permitida" });
        return;
      }
      setSecurityHeaders(res);
      if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
        // Teto contado no stream + timeout: chunked não contorna o
        // limite e drip lento não segura a conexão.
        const result = await readBodyCapped(req);
        if (result.kind === "too-large") {
          if (!res.headersSent) sendJson(res, 413, { erro: "corpo_grande_demais" });
          return;
        }
        if (result.kind === "timeout") {
          if (!res.headersSent) sendJson(res, 408, { erro: "tempo_esgotado" });
          return;
        }
        if (result.kind === "error") {
          if (!res.headersSent) sendJson(res, 400, { erro: "requisicao_invalida" });
          return;
        }
        // Corpo parseado entregue pela API própria do SDK (parsedBody),
        // com o req original — o replay sintético de IncomingMessage
        // executava a tool mas nunca respondia (auditoria 13/12).
        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(result.body.toString("utf8")) as unknown;
        } catch {
          sendJson(res, 400, {
            jsonrpc: "2.0",
            error: { code: -32700, message: "Parse error" },
            id: null,
          });
          return;
        }
        await nodeHandler(req as NodeIncomingMessageLike, res, parsedBody);
        return;
      }
      await nodeHandler(req as NodeIncomingMessageLike, res);
      return;
    }
    if (url.pathname === "/health" && req.method === "GET") {
      sendJson(res, 200, { ok: true, name: SERVER_NAME, version: VERSION });
      return;
    }
    sendJson(res, 404, { erro: "rota_nao_encontrada" });
  }

  return createHttpServer((req: IncomingMessage, res: ServerResponse) => {
    void handleRequest(req, res).catch((error: unknown) => {
      console.error(
        `[brasil-mcp] erro inesperado no HTTP: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!res.headersSent) sendJson(res, 500, { erro: "erro_interno" });
      else res.destroy();
    });
  });
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const server = createBrasilHttpServer();
  // Timeouts do servidor: conexão lenta não segura socket (A20).
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.listen(PORT, HOST, () => {
    console.error(`[brasil-mcp] HTTP em http://${HOST}:${String(PORT)}/mcp`);
  });
}

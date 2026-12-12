#!/usr/bin/env node
import { createServer as createHttpServer, IncomingMessage } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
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
 * - Rate limiting por IP: 600 requisições por minuto por IP (429 com
 *   `Retry-After` ao exceder). As tools têm ainda o próprio limite
 *   (ver `src/rateLimit.ts`).
 * - Teto de corpo: `Content-Length` acima de 1 MB é rejeitado (413)
 *   antes de chegar ao handler do SDK.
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
/** Rate limit HTTP por IP: chamadas por janela de 60 s. */
const HTTP_RATE_LIMIT_WINDOW_MS = 60_000;
const HTTP_RATE_LIMIT_MAX_CALLS = 600;

/** Timestamps das requisições recentes, por IP. */
const requestsByIp = new Map<string, number[]>();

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

/** Rate limit por IP: `true` quando a requisição cabe no limite. */
const MAX_TRACKED_IPS = 10_000;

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

/** Lê o corpo contando bytes (chunked também): null = acima do teto. */
function readBodyCapped(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_REQUEST_BYTES) {
        if (!settled) {
          settled = true;
          resolvePromise(null);
        }
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!settled) {
        settled = true;
        resolvePromise(Buffer.concat(chunks));
      }
    });
    req.on("error", () => {
      if (!settled) {
        settled = true;
        resolvePromise(null);
      }
    });
  });
}

const server = createHttpServer((req: IncomingMessage, res: ServerResponse) => {
  void handleRequest(req, res);
});

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const ip = req.socket.remoteAddress ?? "desconhecido";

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
      // Teto contado no stream: Transfer-Encoding chunked (sem
      // Content-Length) não contorna mais o limite (auditoria 12/12).
      const body = await readBodyCapped(req);
      if (body === null) {
        if (!res.headersSent) sendJson(res, 413, { erro: "corpo_grande_demais" });
        return;
      }
      const replay = new IncomingMessage(req.socket);
      replay.method = req.method;
      replay.url = req.url;
      replay.headers = { ...req.headers, "content-length": String(body.length) };
      replay.push(body);
      replay.push(null);
      void nodeHandler(replay as NodeIncomingMessageLike, res);
      return;
    }
    void nodeHandler(req as NodeIncomingMessageLike, res);
    return;
  }
  if (url.pathname === "/health" && req.method === "GET") {
    sendJson(res, 200, { ok: true, name: SERVER_NAME, version: VERSION });
    return;
  }
  sendJson(res, 404, { erro: "rota_nao_encontrada" });
}

server.listen(PORT, HOST, () => {
  console.error(`[brasil-mcp] HTTP em http://${HOST}:${String(PORT)}/mcp`);
});

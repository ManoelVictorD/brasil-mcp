#!/usr/bin/env node
import { createServer as createHttpServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  toNodeHandler,
  type NodeIncomingMessageLike,
  type NodeServerResponseLike,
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
 */

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";

const handler = createMcpHandler(() => createServer(), {
  onerror: (error) => {
    console.error(`[brasil-mcp] erro no handler HTTP: ${error.message}`);
  },
});
const nodeHandler = toNodeHandler(handler);

const server = createHttpServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
  if (url.pathname === "/mcp") {
    // `node:http` tipa `method` como `string | undefined`; o adaptador
    // do SDK exige `string` — o método sempre existe numa request real.
    void nodeHandler(
      req as NodeIncomingMessageLike,
      res as NodeServerResponseLike,
    );
    return;
  }
  if (url.pathname === "/health" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, name: SERVER_NAME, version: VERSION }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ erro: "rota_nao_encontrada" }));
});

server.listen(PORT, HOST, () => {
  console.error(`[brasil-mcp] HTTP em http://${HOST}:${String(PORT)}/mcp`);
});

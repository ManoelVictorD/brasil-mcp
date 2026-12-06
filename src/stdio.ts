#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";

/**
 * Transporte stdio (padrão, local): o cliente MCP inicia este processo
 * e fala JSON-RPC por stdin/stdout. Nada é escrito em stdout além do
 * protocolo — logs vão para stderr (ver `src/log.ts`).
 */
serveStdio(() => createServer(), {
  onerror: (error) => {
    console.error(`[brasil-mcp] erro no transporte stdio: ${error.message}`);
  },
});

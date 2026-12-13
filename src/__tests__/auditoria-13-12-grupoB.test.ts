/**
 * Auditoria quíntupla 13/12 (grupo B) — regressões:
 * 1. BLOQUEANTE: POST /mcp válido não respondia (replay sintético).
 *    Aqui: integração HTTP de ponta a ponta (initialize + tools/call).
 * 2. CNPJ alfanumérico (IN RFB 2.229/2024) recusado nas 2 tools.
 * 3. Host validation (A55) e timeout de leitura do corpo.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { request } from "node:http";
import type { Server } from "node:http";
import { PassThrough } from "node:stream";
import type { IncomingMessage } from "node:http";
import {
  createBrasilHttpServer,
  isHostAllowed,
  allowedHostnames,
  readBodyCapped,
} from "../http-server.js";
import { validateDocument, isValidCnpj } from "../tools/valida.js";
import { cnpjInputSchema, consultaCnpjHandler } from "../tools/cnpj.js";
import { cache } from "../cache.js";

let server: Server;
let port: number;

beforeAll(async () => {
  server = createBrasilHttpServer();
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  const addr = server.address();
  port = typeof addr === "object" && addr !== null ? addr.port : 0;
});

afterAll(async () => {
  await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
});

interface RawResponse {
  status: number;
  body: string;
}

function rawPost(
  path: string,
  payload: string,
  headers: Record<string, string> = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": String(Buffer.byteLength(payload)),
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => { chunks.push(c); });
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(10_000, () => { req.destroy(new Error("timeout no teste HTTP")); });
    req.end(payload);
  });
}

/** Extrai o objeto JSON-RPC de uma resposta JSON ou SSE (data: ...). */
function parseRpc(body: string): Record<string, unknown> {
  const dataLine = body
    .split("\n")
    .find((line) => line.startsWith("data:"));
  const text = dataLine ? dataLine.slice("data:".length).trim() : body;
  return JSON.parse(text) as Record<string, unknown>;
}

const INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "teste-grupoB", version: "1.0.0" },
  },
});

describe("transporte HTTP de ponta a ponta", () => {
  it("POST /mcp initialize RESPONDE com result (regressão 13/12)", async () => {
    const res = await rawPost("/mcp", INITIALIZE);
    expect(res.status).toBe(200);
    const rpc = parseRpc(res.body);
    expect(rpc.id).toBe(1);
    expect(rpc.result).toBeTruthy();
    expect(JSON.stringify(rpc.result)).toContain("brasil-mcp");
  });

  it("POST /mcp tools/call valida_cpf_cnpj responde com o resultado", async () => {
    const res = await rawPost(
      "/mcp",
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "valida_cpf_cnpj",
          arguments: { documento: "12.ABC.345/01DE-35" },
        },
      }),
    );
    expect(res.status).toBe(200);
    const rpc = parseRpc(res.body);
    expect(JSON.stringify(rpc.result)).toContain('"valido":true');
    expect(JSON.stringify(rpc.result)).toContain('"tipo":"cnpj"');
  });

  it("POST /mcp com JSON inválido -> 400 parse error (não pendura)", async () => {
    const res = await rawPost("/mcp", "{invalido");
    expect(res.status).toBe(400);
    expect(res.body).toContain("-32700");
  });

  it("Host estranho -> 403 mesmo sem Origin (A55/DNS rebinding)", async () => {
    const res = await rawPost("/mcp", INITIALIZE, { host: "evil.example.com" });
    expect(res.status).toBe(403);
  });

  it("Origin estranha -> 403", async () => {
    const res = await rawPost("/mcp", INITIALIZE, { origin: "https://evil.example.com" });
    expect(res.status).toBe(403);
  });

  it("corpo acima de 1 MB -> 413", async () => {
    const res = await rawPost("/mcp", "x".repeat(1_000_001));
    expect(res.status).toBe(413);
  });
});

describe("Host validation (unidade)", () => {
  it("loopback aceita localhost/127.0.0.1/[::1] com porta, recusa resto", () => {
    const allowed = allowedHostnames("127.0.0.1", undefined);
    expect(isHostAllowed("localhost:3000", allowed)).toBe(true);
    expect(isHostAllowed("127.0.0.1:3000", allowed)).toBe(true);
    expect(isHostAllowed("[::1]:3000", allowed)).toBe(true);
    expect(isHostAllowed("evil.com", allowed)).toBe(false);
    expect(isHostAllowed("localhost.evil.com", allowed)).toBe(false);
    expect(isHostAllowed(undefined, allowed)).toBe(false);
  });

  it("ALLOWED_HOSTS define a lista; curinga sem lista aceita qualquer", () => {
    const allowed = allowedHostnames("0.0.0.0", "mcp.exemplo.com.br");
    expect(isHostAllowed("mcp.exemplo.com.br", allowed)).toBe(true);
    expect(isHostAllowed("outro.com", allowed)).toBe(false);
    expect(allowedHostnames("0.0.0.0", undefined)).toBeNull();
  });
});

describe("readBodyCapped com timeout", () => {
  it("drip lento é cortado pelo timeout", async () => {
    const stream = new PassThrough() as unknown as IncomingMessage;
    const promise = readBodyCapped(stream, 50);
    (stream as unknown as PassThrough).write('{"parcial"');
    const result = await promise;
    expect(result.kind).toBe("timeout");
  });
});

describe("CNPJ alfanumérico (IN RFB 2.229/2024)", () => {
  it("exemplo oficial da Receita valida: 12.ABC.345/01DE-35", () => {
    expect(validateDocument("12.ABC.345/01DE-35")).toEqual({ valido: true, tipo: "cnpj" });
    expect(validateDocument("12ABC34501DE35")).toEqual({ valido: true, tipo: "cnpj" });
    expect(validateDocument("12.abc.345/01de-35")).toEqual({ valido: true, tipo: "cnpj" });
    expect(isValidCnpj("12ABC34501DE35")).toBe(true);
  });

  it("DV errado ou letra no DV invalida", () => {
    expect(validateDocument("12.ABC.345/01DE-36").valido).toBe(false);
    expect(validateDocument("12.ABC.345/01DE-3A")).toEqual({ valido: false, tipo: null });
    expect(isValidCnpj("12ABC34501DE3A")).toBe(false);
  });

  it("CNPJ numérico e CPF seguem valendo; CPF com letra não", () => {
    expect(validateDocument("11.222.333/0001-81")).toEqual({ valido: true, tipo: "cnpj" });
    expect(validateDocument("529.982.247-25")).toEqual({ valido: true, tipo: "cpf" });
    expect(validateDocument("5299822472A")).toEqual({ valido: false, tipo: null });
  });

  it("consulta_cnpj aceita alfanumérico formatado e normaliza", () => {
    expect(cnpjInputSchema.parse({ cnpj: "12.ABC.345/01DE-35" })).toEqual({
      cnpj: "12ABC34501DE35",
    });
    expect(cnpjInputSchema.parse({ cnpj: "11222333000181" })).toEqual({
      cnpj: "11222333000181",
    });
    expect(() => cnpjInputSchema.parse({ cnpj: "12ABC34501DE3A" })).toThrow();
  });

  it("consulta_cnpj alfanumérico chega à BrasilAPI normalizado", async () => {
    cache.clear();
    const fetchMock = vi.fn((url: string) => {
      expect(url).toContain("/api/cnpj/v1/12ABC34501DE35");
      const response = new Response(
        JSON.stringify({
          cnpj: "12ABC34501DE35",
          razao_social: "EMPRESA TESTE LTDA",
          nome_fantasia: null,
          descricao_situacao_cadastral: "ATIVA",
          municipio: "BELO HORIZONTE",
          uf: "MG",
          cnae_fiscal: 6201501,
          cnae_fiscal_descricao: "Desenvolvimento de programas",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
      return Promise.resolve(response);
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await consultaCnpjHandler({ cnpj: "12.ABC.345/01DE-35" });
      expect(result.isError).toBeFalsy();
      expect(JSON.stringify(result)).toContain("12ABC34501DE35");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

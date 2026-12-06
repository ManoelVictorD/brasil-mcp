import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createServer } from "../server.js";
import { cache } from "../cache.js";
import { jsonResponse, resultJson } from "./helpers.js";

/**
 * Teste de protocolo: cliente e servidor MCP reais conversando pelo
 * transporte em memória do SDK v2 — o mesmo caminho que o Inspector
 * e os clientes MCP percorrem (tools/list + tools/call).
 */
describe("protocolo MCP (cliente ↔ servidor, em memória)", () => {
  const fetchMock = vi.fn();
  let client: Client;
  let server: ReturnType<typeof createServer>;

  beforeEach(async () => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    server = createServer();
    await server.connect(serverTransport);
    client = new Client(
      { name: "brasil-mcp-test-client", version: "1.0.0" },
      { capabilities: {} },
    );
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
    vi.unstubAllGlobals();
  });

  it("tools/list mostra as 5 tools, todas somente leitura", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "cambio_bcb",
      "consulta_cep",
      "consulta_cnpj",
      "feriados_nacionais",
      "valida_cpf_cnpj",
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.description).toBeTruthy();
    }
  });

  it("tools/call valida_cpf_cnpj responde no formato certo", async () => {
    const result = await client.callTool({
      name: "valida_cpf_cnpj",
      arguments: { documento: "11144477735" },
    });
    expect(result.isError).toBeFalsy();
    expect(resultJson(result)).toEqual({ valido: true, tipo: "cpf" });
    expect(result.structuredContent).toEqual({ valido: true, tipo: "cpf" });
  });

  it("tools/call consulta_cep usa o fetch mockado e devolve o endereço", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cep: "30140-071",
        logradouro: "Rua dos Aimorés",
        bairro: "Boa Viagem",
        localidade: "Belo Horizonte",
        uf: "MG",
        ibge: "3106200",
      }),
    );
    const result = await client.callTool({
      name: "consulta_cep",
      arguments: { cep: "30140071" },
    });
    expect(result.isError).toBeFalsy();
    expect(resultJson(result)).toMatchObject({ cidade: "Belo Horizonte" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tools/call aceita CEP enviado como número JSON (coerção)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cep: "30140-071",
        logradouro: "Rua dos Aimorés",
        bairro: "Boa Viagem",
        localidade: "Belo Horizonte",
        uf: "MG",
        ibge: "3106200",
      }),
    );
    const result = await client.callTool({
      name: "consulta_cep",
      arguments: { cep: 30140071 },
    });
    expect(result.isError).toBeFalsy();
    expect(resultJson(result)).toMatchObject({ cidade: "Belo Horizonte" });
  });

  it("argumentos inválidos são rejeitados pelo SDK antes do handler", async () => {
    // O SDK v2 devolve o erro de validação como resultado (isError),
    // não como exceção — o handler nunca é chamado e a rede não é tocada.
    const result = await client.callTool({
      name: "consulta_cep",
      arguments: { cep: "1234567" },
    });
    expect(result.isError).toBe(true);
    const first = result.content[0];
    expect(first).toBeDefined();
    expect("text" in (first ?? {})).toBe(true);
    expect((first as { text: string }).text).toMatch(
      /Invalid arguments for tool consulta_cep/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tool inexistente é rejeitada pelo protocolo", async () => {
    await expect(
      client.callTool({ name: "consulta_pix", arguments: {} }),
    ).rejects.toThrow();
  });
});

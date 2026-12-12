import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fetchJson } from "../fetchJson.js";
import { sanitizeOutput, errorResult } from "../results.js";
import { cache } from "../cache.js";
import { consultaCep } from "../tools/cep.js";
import { cambioBcb } from "../tools/cambio.js";
import { validateDocument, validaInputSchema } from "../tools/valida.js";
import { cepInputSchema } from "../tools/cep.js";
import { jsonResponse } from "./helpers.js";

/** Regressões da auditoria 12/12 (passadas 3/4). */
describe("auditoria 12/12 — brasil-mcp", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fetchJson não segue redirect e recusa host fora da allowlist", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await fetchJson("https://viacep.com.br/ws/01310100/json/", z.object({ ok: z.boolean() }), "ViaCEP");
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).redirect).toBe("error");
    await expect(
      fetchJson("http://169.254.169.254/latest/meta-data", z.object({}), "Teste"),
    ).rejects.toThrow(/destino não permitido/);
    await expect(
      fetchJson("https://evil.example/x", z.object({}), "Teste"),
    ).rejects.toThrow(/destino não permitido/);
  });

  it("CEP devolvido diferente do pedido é rejeitado", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cep: "20040-020",
        logradouro: "Rua Outra",
        bairro: "Centro",
        localidade: "Rio de Janeiro",
        uf: "RJ",
        ibge: "3304557",
      }),
    );
    await expect(consultaCep("01310100")).rejects.toThrow(/formato inesperado/);
  });

  it("câmbio ignora boletim de outro dia e cotação negativa", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        value: [
          { cotacaoCompra: 5.0, cotacaoVenda: 5.01, dataHoraCotacao: "2026-12-03 13:00:00.000000" },
          { cotacaoCompra: 5.2, cotacaoVenda: 5.21, dataHoraCotacao: "2026-12-04 10:00:00.000000" },
          { cotacaoCompra: 5.3, cotacaoVenda: 5.31, dataHoraCotacao: "2026-12-04 13:00:00.000000" },
        ],
      }),
    );
    const r = await cambioBcb({ moeda: "USD", data: "2026-12-04" });
    expect(r.cotacao_compra).toBe(5.3);
    cache.clear();
    fetchMock.mockResolvedValue(
      jsonResponse({
        value: [{ cotacaoCompra: -1, cotacaoVenda: -1, dataHoraCotacao: "2026-12-04 13:00:00.000000" }],
      }),
    );
    await expect(cambioBcb({ moeda: "EUR", data: "2026-12-04" })).rejects.toThrow();
  });

  it("sanitização cobre C1, bidi, zero-width, chaves e __proto__", () => {
    const clean = sanitizeOutput({
      texto: "a\u0085b\u202ec\u200bd",
      ["__proto__"]: { poluido: true },
      aninhado: { ["chave\u0001ruim"]: "ok" },
    }) as Record<string, unknown>;
    expect(clean.texto).toBe("abcd");
    expect(Object.prototype).not.toHaveProperty("poluido");
    expect(JSON.stringify(clean)).not.toContain("__proto__");
    expect(JSON.stringify(clean)).toContain("chaveruim");
    const erro = errorResult("x", "detalhe\u202eoculto");
    expect(JSON.stringify(erro)).not.toContain("\u202e");
  });

  it("documento com lixo ao redor não valida; objeto/booleano rejeitados", () => {
    expect(validateDocument("x11144477735").valido).toBe(false);
    expect(validateDocument("111.444.777-35").valido).toBe(true);
    expect(validaInputSchema.safeParse({ documento: true }).success).toBe(false);
    expect(validaInputSchema.safeParse({ documento: {} }).success).toBe(false);
    expect(cepInputSchema.safeParse({ cep: true }).success).toBe(false);
    expect(cepInputSchema.safeParse({ cep: 1310100 }).success).toBe(false);
  });

  it("cache devolve clone: mutação não envenena", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cep: "01310-100",
        logradouro: "Av. Paulista",
        bairro: "Bela Vista",
        localidade: "São Paulo",
        uf: "SP",
        ibge: "3550308",
      }),
    );
    const first = await consultaCep("01310100");
    first.logradouro = "ADULTERADO";
    const second = await consultaCep("01310100");
    expect(second.logradouro).toBe("Av. Paulista");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

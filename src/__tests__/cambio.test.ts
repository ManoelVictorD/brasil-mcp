import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  cambioBcb,
  cambioBcbHandler,
  cambioInputSchema,
} from "../tools/cambio.js";
import { cache } from "../cache.js";
import { jsonResponse, resultJson } from "./helpers.js";

function bcbResponse(quotes: Array<{ compra: number; venda: number; boletim: string }>, data = "2026-12-04") {
  return {
    "@odata.context": "https://example.test/$metadata#_CotacaoMoedaDia",
    value: quotes.map((q) => ({
      paridadeCompra: 1,
      paridadeVenda: 1,
      cotacaoCompra: q.compra,
      cotacaoVenda: q.venda,
      dataHoraCotacao: `${data} 13:00:00.000000`,
      tipoBoletim: q.boletim,
    })),
  };
}

describe("cambio_bcb", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("devolve o último boletim do dia (Fechamento)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        bcbResponse([
          { compra: 5.7, venda: 5.7007, boletim: "Abertura" },
          { compra: 5.6919, venda: 5.6925, boletim: "Intermediário" },
          { compra: 5.6832, venda: 5.6838, boletim: "Fechamento" },
        ]),
      ),
    );
    const result = await cambioBcb({ moeda: "USD", data: "2026-12-04" });
    expect(result).toEqual({
      moeda: "USD",
      data: "2026-12-04",
      cotacao_compra: 5.6832,
      cotacao_venda: 5.6838,
    });
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("@moeda='USD'");
    expect(url).toContain("@dataCotacao='12-04-2026'");
  });

  it("em dia sem cotação (domingo), volta ao último dia útil e avisa", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ value: [] }))
      .mockResolvedValueOnce(
        jsonResponse(
          bcbResponse([{ compra: 5.6832, venda: 5.6838, boletim: "Fechamento" }], "2026-12-05"),
        ),
      );
    const result = await cambioBcb({ moeda: "USD", data: "2026-12-06" });
    expect(result).toEqual({
      moeda: "USD",
      data: "2026-12-05",
      cotacao_compra: 5.6832,
      cotacao_venda: 5.6838,
      data_solicitada: "2026-12-06",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sem cotação em 8 dias seguidos, vira erro estruturado", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ value: [] })));
    const result = await cambioBcbHandler({ moeda: "EUR", data: "2026-12-06" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("api_publica_indisponivel");
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it("segunda chamada igual em < 5 min não bate na rede (cache)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        bcbResponse([{ compra: 5.6832, venda: 5.6838, boletim: "Fechamento" }]),
      ),
    );
    await cambioBcb({ moeda: "GBP", data: "2026-12-04" });
    await cambioBcb({ moeda: "GBP", data: "2026-12-04" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("o esquema rejeita moeda fora de USD/EUR/GBP e data fora do formato", () => {
    expect(() => cambioInputSchema.parse({ moeda: "JPY" })).toThrow();
    expect(() =>
      cambioInputSchema.parse({ moeda: "USD", data: "04/12/2026" }),
    ).toThrow();
    expect(cambioInputSchema.parse({ moeda: "USD" })).toEqual({ moeda: "USD" });
    expect(cambioInputSchema.parse({ moeda: "EUR", data: "2026-12-04" })).toEqual({
      moeda: "EUR",
      data: "2026-12-04",
    });
  });

  it("schema rejeita data com formato válido mas impossível (2026-13-99)", () => {
    expect(
      cambioInputSchema.safeParse({ moeda: "USD", data: "2026-13-99" })
        .success,
    ).toBe(false);
    expect(
      cambioInputSchema.safeParse({ moeda: "USD", data: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      cambioInputSchema.safeParse({ moeda: "USD", data: "2026-12-04" })
        .success,
    ).toBe(true);
  });

  it("handler revalida a entrada e não toca na rede quando inválida", async () => {
    const result = await cambioBcbHandler({
      moeda: "USD",
      data: "2026-13-99",
    });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("entrada_invalida");
    expect(fetchMock).not.toHaveBeenCalled();
  });

});

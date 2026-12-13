import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { consultaCep, consultaCepHandler, cepInputSchema } from "../tools/cep.js";
import { cache } from "../cache.js";
import { jsonResponse, resultJson } from "./helpers.js";

const VIA_CEP_OK = {
  cep: "30140-071",
  logradouro: "Rua dos Aimorés",
  complemento: "de 971/972 a 1399/1400",
  unidade: "",
  bairro: "Boa Viagem",
  localidade: "Belo Horizonte",
  uf: "MG",
  estado: "Minas Gerais",
  regiao: "Sudeste",
  ibge: "3106200",
  gia: "",
  ddd: "31",
  siafi: "4123",
};

describe("consulta_cep", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("devolve o endereço mapeado para o contrato da tool", async () => {
    fetchMock.mockResolvedValue(jsonResponse(VIA_CEP_OK));
    const result = await consultaCep("30140071");
    expect(result).toEqual({
      cep: "30140071",
      logradouro: "Rua dos Aimorés",
      bairro: "Boa Viagem",
      cidade: "Belo Horizonte",
      uf: "MG",
      ibge: "3106200",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://viacep.com.br/ws/30140071/json/",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("o handler devolve structuredContent + texto JSON", async () => {
    fetchMock.mockResolvedValue(jsonResponse(VIA_CEP_OK));
    const result = await consultaCepHandler({ cep: "30140071" });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ cidade: "Belo Horizonte" });
    expect(resultJson(result)).toMatchObject({ cep: "30140071" });
  });

  it("CEP inexistente vira erro estruturado, não exceção", async () => {
    // A ViaCEP real devolve {"erro": "true"} como string.
    fetchMock.mockResolvedValue(jsonResponse({ erro: "true" }));
    const result = await consultaCepHandler({ cep: "99999999" });
    expect(result.isError).toBe(true);
    expect(resultJson(result)).toEqual({
      erro: "cep_nao_encontrado",
      detalhe: "Nenhum endereço encontrado para o CEP 99999999.",
    });
  });

  it("CEP inexistente com erro booleano também vira cep_nao_encontrado", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ erro: true }));
    const result = await consultaCepHandler({ cep: "99999999" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("cep_nao_encontrado");
  });

  it("API fora do ar (500) vira erro estruturado após 1 retry", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ erro: "x" }, 500));
    const result = await consultaCepHandler({ cep: "30140071" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("api_publica_indisponivel");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("timeout vira erro estruturado", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );
    const result = await consultaCepHandler({ cep: "30140071" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).detalhe).toMatch(/tempo esgotado/);
  });

  it("segunda chamada igual em < 5 min não bate na rede (cache)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(VIA_CEP_OK));
    await consultaCep("30140071");
    await consultaCep("30140071");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("CEP diferente é outra chave de cache", async () => {
    // O mock ecoa o CEP da URL: a tool rejeita upstream que devolve
    // outro CEP como verdade (eco do identificador).
    fetchMock.mockImplementation((url: string) => {
      const cep = /\/ws\/(\d{8})\//.exec(String(url))?.[1] ?? "30140071";
      return Promise.resolve(
        jsonResponse({ ...VIA_CEP_OK, cep: `${cep.slice(0, 5)}-${cep.slice(5)}` }),
      );
    });
    await consultaCep("30140071");
    await consultaCep("01310100");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("o esquema aceita CEP numérico e normaliza para string", () => {
    // Alguns clientes MCP enviam o CEP como número JSON (sem aspas).
    expect(cepInputSchema.parse({ cep: 30140071 })).toEqual({
      cep: "30140071",
    });
  });

  it("o esquema rejeita CEP com 7 dígitos e com letra", () => {
    expect(() => cepInputSchema.parse({ cep: "3014007" })).toThrow();
    expect(() => cepInputSchema.parse({ cep: "30140-071" })).toThrow();
    expect(() => cepInputSchema.parse({ cep: "3014007a" })).toThrow();
    expect(cepInputSchema.parse({ cep: "30140071" })).toEqual({
      cep: "30140071",
    });
  });
});

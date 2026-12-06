import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  consultaCnpj,
  consultaCnpjHandler,
  cnpjInputSchema,
} from "../tools/cnpj.js";
import { cache } from "../cache.js";
import { jsonResponse, resultJson } from "./helpers.js";

const BRASIL_API_CNPJ_OK = {
  cnpj: "00000000000191",
  razao_social: "BANCO DO BRASIL SA",
  nome_fantasia: "DIRECAO GERAL",
  descricao_situacao_cadastral: "ATIVA",
  situacao_cadastral: 2,
  municipio: "BRASILIA",
  uf: "DF",
  cnae_fiscal: 6422100,
  cnae_fiscal_descricao: "Bancos múltiplos, com carteira comercial",
};

describe("consulta_cnpj", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("devolve só os campos do contrato (sem QSA, sócios ou endereço)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ ...BRASIL_API_CNPJ_OK, qsa: [{ nome_socio: "ALGUÉM" }] }),
    );
    const result = await consultaCnpj("00000000000191");
    expect(result).toEqual({
      cnpj: "00000000000191",
      razao_social: "BANCO DO BRASIL SA",
      nome_fantasia: "DIRECAO GERAL",
      situacao: "ATIVA",
      municipio: "BRASILIA",
      uf: "DF",
      cnae: 6422100,
      cnae_descricao: "Bancos múltiplos, com carteira comercial",
    });
    expect("qsa" in result).toBe(false);
  });

  it("nome fantasia nulo vira string vazia", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ ...BRASIL_API_CNPJ_OK, nome_fantasia: null }),
    );
    const result = await consultaCnpj("00000000000191");
    expect(result.nome_fantasia).toBe("");
  });

  it("CNPJ inexistente (404) vira erro estruturado", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "CNPJ não encontrado" }, 404));
    const result = await consultaCnpjHandler({ cnpj: "99999999000199" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("cnpj_nao_encontrado");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rate limit (429) vira erro estruturado próprio", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "muitas requisições" }, 429));
    const result = await consultaCnpjHandler({ cnpj: "00000000000191" });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("limite_api_publica");
  });

  it("segunda chamada igual em < 5 min não bate na rede (cache)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(BRASIL_API_CNPJ_OK));
    await consultaCnpj("00000000000191");
    await consultaCnpj("00000000000191");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("o esquema rejeita CNPJ com letra e com 13 dígitos", () => {
    expect(() => cnpjInputSchema.parse({ cnpj: "0000000000019a" })).toThrow();
    expect(() => cnpjInputSchema.parse({ cnpj: "0000000000019" })).toThrow();
    expect(cnpjInputSchema.parse({ cnpj: "00000000000191" })).toEqual({
      cnpj: "00000000000191",
    });
  });
});

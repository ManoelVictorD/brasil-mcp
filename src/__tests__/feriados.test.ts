import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  feriadosNacionais,
  feriadosNacionaisHandler,
  feriadosInputSchema,
} from "../tools/feriados.js";
import { cache } from "../cache.js";
import { jsonResponse, resultJson } from "./helpers.js";

const BRASIL_API_FERIADOS_2026 = [
  { date: "2026-01-01", name: "Confraternização mundial", type: "national", weekday: "quinta-feira" },
  { date: "2026-04-03", name: "Sexta-feira Santa", type: "national", weekday: "sexta-feira" },
  { date: "2026-09-07", name: "Independência do Brasil", type: "national", weekday: "segunda-feira" },
];

describe("feriados_nacionais", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    cache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("traduz os campos para pt-BR e inclui o ano", async () => {
    fetchMock.mockResolvedValue(jsonResponse(BRASIL_API_FERIADOS_2026));
    const result = await feriadosNacionais(2026);
    expect(result).toEqual({
      ano: 2026,
      feriados: [
        { data: "2026-01-01", nome: "Confraternização mundial", tipo: "national" },
        { data: "2026-04-03", nome: "Sexta-feira Santa", tipo: "national" },
        { data: "2026-09-07", nome: "Independência do Brasil", tipo: "national" },
      ],
    });
  });

  it("ano sem feriados (404) vira erro estruturado", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "não achado" }, 404));
    const result = await feriadosNacionaisHandler({ ano: 1900 });
    expect(result.isError).toBe(true);
    expect(resultJson(result).erro).toBe("ano_sem_feriados");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("segunda chamada igual em < 5 min não bate na rede (cache)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(BRASIL_API_FERIADOS_2026));
    await feriadosNacionais(2026);
    await feriadosNacionais(2026);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("o esquema rejeita ano fora do intervalo e ano não inteiro", () => {
    expect(() => feriadosInputSchema.parse({ ano: 1899 })).toThrow();
    expect(() => feriadosInputSchema.parse({ ano: 2101 })).toThrow();
    expect(() => feriadosInputSchema.parse({ ano: 2026.5 })).toThrow();
    expect(feriadosInputSchema.parse({ ano: 2026 })).toEqual({ ano: 2026 });
  });
});

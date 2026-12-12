import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { fetchJson, UpstreamError, FETCH_TIMEOUT_MS } from "../fetchJson.js";

const schema = z.object({ ok: z.boolean() });

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("fetchJson", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("devolve o JSON validado quando a API responde 200", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    const data = await fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste");
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("passa timeout de 5 s e Accept: application/json", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toMatchObject({ Accept: "application/json" });
    // O sinal é um AbortSignal.timeout(5000): dispara sozinho após 5 s.
    expect(FETCH_TIMEOUT_MS).toBe(5_000);
  });

  it("tenta 1x de novo em HTTP 500 e desiste após o retry", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ erro: "x" }, 500));
    await expect(
      fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste"),
    ).rejects.toThrow(UpstreamError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("tenta 1x de novo em erro de rede e recupera no retry", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const data = await fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste");
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("não retenta HTTP 404 e carrega o status no erro", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "não achado" }, 404));
    const error = await fetchJson(
      "https://viacep.com.br/ws/01310100/json/",
      schema,
      "Teste",
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect((error as UpstreamError).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejeita resposta fora do formato em vez de devolver dado errado", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ outro_campo: 1 }));
    await expect(
      fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste"),
    ).rejects.toThrow(/formato inesperado/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("transforma timeout em UpstreamError com mensagem clara", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );
    await expect(
      fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste"),
    ).rejects.toThrow(/tempo esgotado/);
    // Timeout também retenta 1x (o segundo também estoura).
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejeita resposta acima de 1 MB sem acumular o corpo", async () => {
    const big = new Response("x".repeat(1_000_001), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    fetchMock.mockResolvedValue(big);
    await expect(
      fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste"),
    ).rejects.toThrow(/grande demais/);
    // Resposta gigante é erro determinístico: não retenta.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejeita corpo que não é JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response("não-json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(
      fetchJson("https://viacep.com.br/ws/01310100/json/", schema, "Teste"),
    ).rejects.toThrow(/JSON inválido/);
  });
});

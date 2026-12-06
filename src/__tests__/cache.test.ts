import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cache, CACHE_TTL_MS } from "../cache.js";

describe("cache (TTL 5 min, em memória)", () => {
  beforeEach(() => {
    cache.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("devolve o valor guardado antes do TTL", () => {
    cache.set("k", { a: 1 });
    expect(cache.get("k")).toEqual({ a: 1 });
  });

  it("retorna undefined para chave inexistente", () => {
    expect(cache.get("ausente")).toBeUndefined();
  });

  it("expira após 5 minutos (relógio controlado)", () => {
    const now = Date.now();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(now);
    cache.set("k", "v");
    expect(cache.get("k")).toBe("v");
    // Dentro do TTL: ainda vale.
    nowSpy.mockReturnValue(now + CACHE_TTL_MS - 1);
    expect(cache.get("k")).toBe("v");
    // Depois do TTL: expirou.
    nowSpy.mockReturnValue(now + CACHE_TTL_MS + 1);
    expect(cache.get("k")).toBeUndefined();
  });

  it("chaves diferentes não colidem", () => {
    cache.set("cep:30140071", "endereco-a");
    cache.set("cep:01310100", "endereco-b");
    expect(cache.get("cep:30140071")).toBe("endereco-a");
    expect(cache.get("cep:01310100")).toBe("endereco-b");
  });

  it("clear() esvazia tudo", () => {
    cache.set("k", "v");
    cache.clear();
    expect(cache.get("k")).toBeUndefined();
  });

  it("teto de 1000 entradas: a mais antiga sai quando enche", async () => {
    const { MAX_CACHE_ENTRIES } = await import("../cache.js");
    for (let i = 0; i < MAX_CACHE_ENTRIES; i++) {
      cache.set(`k${String(i)}`, `v${String(i)}`);
    }
    expect(cache.get("k0")).toBe("v0");
    cache.set("k-nova", "v-nova");
    expect(cache.get("k0")).toBeUndefined();
    expect(cache.get("k-nova")).toBe("v-nova");
    expect(cache.get(`k${String(MAX_CACHE_ENTRIES - 1)}`)).toBe(
      `v${String(MAX_CACHE_ENTRIES - 1)}`,
    );
  });
});

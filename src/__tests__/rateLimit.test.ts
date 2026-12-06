import { describe, expect, it, beforeEach } from "vitest";
import {
  checkRateLimit,
  rateLimitExceeded,
  resetRateLimits,
  RATE_LIMIT_MAX_CALLS,
  RATE_LIMIT_WINDOW_MS,
} from "../rateLimit.js";

describe("rate limit por tool (120/min por padrão)", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("permite chamadas dentro do limite", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_CALLS; i++) {
      expect(checkRateLimit("consulta_cep").allowed).toBe(true);
    }
  });

  it("barra a chamada seguinte ao limite, com tempo de espera", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_CALLS; i++) {
      checkRateLimit("consulta_cep");
    }
    const check = checkRateLimit("consulta_cep");
    expect(check.allowed).toBe(false);
    expect(check.retryAfterSeconds).toBeGreaterThan(0);
    expect(check.retryAfterSeconds).toBeLessThanOrEqual(
      RATE_LIMIT_WINDOW_MS / 1000,
    );
    expect(rateLimitExceeded("consulta_cep")).toMatchObject({
      isError: true,
    });
  });

  it("o limite é por tool: estourar uma não afeta a outra", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_CALLS; i++) {
      checkRateLimit("consulta_cep");
    }
    expect(checkRateLimit("consulta_cep").allowed).toBe(false);
    expect(checkRateLimit("consulta_cnpj").allowed).toBe(true);
  });

  it("o erro estruturado diz o limite e o tempo de espera", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_CALLS; i++) {
      checkRateLimit("valida_cpf_cnpj");
    }
    const result = rateLimitExceeded("valida_cpf_cnpj");
    expect(result).not.toBeNull();
    const first = result?.content[0];
    expect(first).toBeDefined();
    const text = (first as { text: string }).text;
    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed.erro).toBe("limite_de_chamadas");
    expect(parsed.detalhe).toMatch(/120 chamadas por minuto/);
    expect(parsed.detalhe).toMatch(/Aguarde \d+ s/);
  });

  it("resetRateLimits() zera os contadores", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_CALLS; i++) {
      checkRateLimit("cambio_bcb");
    }
    expect(checkRateLimit("cambio_bcb").allowed).toBe(false);
    resetRateLimits();
    expect(checkRateLimit("cambio_bcb").allowed).toBe(true);
  });
});

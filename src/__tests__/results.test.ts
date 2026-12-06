import { describe, expect, it } from "vitest";
import { okResult, sanitizeOutput } from "../results.js";

describe("sanitização da saída (results)", () => {
  it("remove caracteres de controle de strings", () => {
    const clean = sanitizeOutput({
      logradouro: "Rua A\u0000\u0007\u001b[31m",
      cidade: "Belo Horizonte\n",
    });
    expect(clean.logradouro).toBe("Rua A[31m");
    // \n legítimo é preservado.
    expect(clean.cidade).toBe("Belo Horizonte\n");
  });

  it("corta strings acima de 500 caracteres", () => {
    const clean = sanitizeOutput({ nome: "x".repeat(2000) });
    expect((clean.nome as string).length).toBe(500);
  });

  it("sanitiza recursivamente (arrays e objetos aninhados)", () => {
    const clean = sanitizeOutput({
      feriados: [{ nome: "Natal\u0000", data: "2026-12-25" }],
    });
    const feriados = clean.feriados as Array<Record<string, unknown>>;
    expect(feriados[0]?.nome).toBe("Natal");
  });

  it("não altera números, booleanos nem nulos", () => {
    const clean = sanitizeOutput({ n: 42, ok: true, nada: null });
    expect(clean).toEqual({ n: 42, ok: true, nada: null });
  });

  it("okResult devolve texto JSON válido e sanitizado", () => {
    const result = okResult({ logradouro: "Rua A\u0000B" });
    const first = result.content[0];
    expect(first).toBeDefined();
    const parsed = JSON.parse((first as { text: string }).text) as Record<
      string,
      unknown
    >;
    expect(parsed.logradouro).toBe("Rua AB");
    expect(result.structuredContent).toEqual({ logradouro: "Rua AB" });
  });
});

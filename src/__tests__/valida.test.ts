import { describe, expect, it } from "vitest";
import { validateDocument, isValidCpf, isValidCnpj } from "../tools/valida.js";

/**
 * Vetores conhecidos, verificados contra o algoritmo (módulo 11) antes
 * de entrar na suíte — 100% dos casos precisam estar certos.
 */
describe("isValidCpf", () => {
  it.each(["11144477735", "12345678909", "52998224725"])(
    "aceita o CPF válido %s",
    (cpf) => {
      expect(isValidCpf(cpf)).toBe(true);
    },
  );

  it.each(["11144477736", "12345678900", "52998224726"])(
    "rejeita o CPF %s (dígito verificador errado)",
    (cpf) => {
      expect(isValidCpf(cpf)).toBe(false);
    },
  );

  it.each(["00000000000", "11111111111", "99999999999"])(
    "rejeita a sequência repetida %s",
    (cpf) => {
      expect(isValidCpf(cpf)).toBe(false);
    },
  );

  it("rejeita CPF com tamanho errado", () => {
    expect(isValidCpf("1114447773")).toBe(false);
    expect(isValidCpf("111444777355")).toBe(false);
  });
});

describe("isValidCnpj", () => {
  it.each(["11222333000181", "00000000000191"])(
    "aceita o CNPJ válido %s",
    (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(true);
    },
  );

  it.each(["11222333000182", "00000000000192"])(
    "rejeita o CNPJ %s (dígito verificador errado)",
    (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(false);
    },
  );

  it.each(["00000000000000", "11111111111111"])(
    "rejeita a sequência repetida %s",
    (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(false);
    },
  );

  it("rejeita CNPJ com tamanho errado", () => {
    expect(isValidCnpj("1122233300018")).toBe(false);
    expect(isValidCnpj("112223330001810")).toBe(false);
  });
});

describe("validateDocument", () => {
  it("classifica CPF válido", () => {
    expect(validateDocument("11144477735")).toEqual({
      valido: true,
      tipo: "cpf",
    });
  });

  it("classifica CNPJ válido", () => {
    expect(validateDocument("11222333000181")).toEqual({
      valido: true,
      tipo: "cnpj",
    });
  });

  it("aceita documento formatado (pontos, traço, barra)", () => {
    expect(validateDocument("111.444.777-35")).toEqual({
      valido: true,
      tipo: "cpf",
    });
    expect(validateDocument("11.222.333/0001-81")).toEqual({
      valido: true,
      tipo: "cnpj",
    });
  });

  it("classifica CPF inválido como cpf + valido false", () => {
    expect(validateDocument("11144477736")).toEqual({
      valido: false,
      tipo: "cpf",
    });
  });

  it("classifica CNPJ inválido como cnpj + valido false", () => {
    expect(validateDocument("11222333000182")).toEqual({
      valido: false,
      tipo: "cnpj",
    });
  });

  it("retorna tipo null para tamanho que não é CPF nem CNPJ", () => {
    expect(validateDocument("12345")).toEqual({ valido: false, tipo: null });
    expect(validateDocument("")).toEqual({ valido: false, tipo: null });
  });

  it("letras só valem no formato CNPJ alfanumérico (DV confere)", () => {
    // "abc" + CPF válido vira candidato a CNPJ alfanumérico de 14
    // caracteres, mas o DV não confere: inválido, nunca CPF válido.
    expect(validateDocument("abc11144477735")).toEqual({
      valido: false,
      tipo: "cnpj",
    });
    // Símbolo fora da formatação continua inválido sem tipo.
    expect(validateDocument("11144477735!")).toEqual({
      valido: false,
      tipo: null,
    });
  });
});

import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { logTool } from "../log.js";
import { rateLimitExceeded } from "../rateLimit.js";
import { errorResult, okResult } from "../results.js";

/**
 * valida_cpf_cnpj — validação dos dígitos verificadores de CPF e CNPJ.
 * Pura, sem rede: a única tool que não toca em API pública.
 *
 * Algoritmo (módulo 11, o mesmo da Receita Federal):
 * - CPF: 11 dígitos; 1º dígito com pesos 10..2, 2º com pesos 11..2.
 * - CNPJ: 14 caracteres; desde a IN RFB 2.229/2024 os 12 primeiros podem
 *   ser alfanuméricos [0-9A-Z] e os 2 dígitos verificadores são numéricos.
 *   Valor de cada caractere no módulo 11 = código ASCII − 48 ('0'=0, 'A'=17).
 *   Pesos: 1º dígito 5..2,9..2; 2º 6..2,9..2.
 * Sequências de dígitos iguais (000..., 111...) são inválidas por
 * definição, mesmo passando na conta.
 */

export const validaInputSchema = z.object({
  documento: z
    .union([
      z.string().min(1, "Informe o documento").max(18, "Documento longo demais"),
      z.number().int().nonnegative().transform((v) => String(v)).pipe(z.string().max(18)),
    ])
    .describe("CPF (11 dígitos) ou CNPJ (14 caracteres, alfanumérico desde 2026), com ou sem formatação."),
});

export const validaOutputSchema = z.object({
  valido: z.boolean(),
  tipo: z.enum(["cpf", "cnpj"]).nullable(),
});

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Normaliza CNPJ: remove formatação e sobe para maiúsculas. */
export function normalizeCnpj(value: string): string {
  return value.replace(/[./\- ]/g, "").toUpperCase();
}

/** Formato do CNPJ (numérico ou alfanumérico): 12 [0-9A-Z] + 2 DV numéricos. */
export const CNPJ_FORMAT = /^[0-9A-Z]{12}\d{2}$/;

/** Só caracteres de documento; qualquer outro (letra solta, símbolo) invalida. */
function hasOnlyDocumentChars(value: string): boolean {
  return /^[0-9A-Za-z.\-/ ]+$/.test(value.trim());
}

function allSameDigits(digits: string): boolean {
  return /^(\d)\1+$/.test(digits);
}

function checkDigit(digits: number[], weights: number[]): number {
  const sum = digits.reduce((acc, d, i) => acc + d * (weights[i] ?? 0), 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || allSameDigits(digits)) return false;
  const nums = digits.split("").map(Number);
  const d1 = checkDigit(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== nums[9]) return false;
  const d2 = checkDigit(nums.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === nums[10];
}

export function isValidCnpj(value: string): boolean {
  const cnpj = normalizeCnpj(value);
  if (!CNPJ_FORMAT.test(cnpj)) return false;
  if (/^(.)\1{13}$/.test(cnpj)) return false;
  // Valor módulo 11: ASCII − 48 (dígito vale ele mesmo; 'A' vale 17).
  const values = cnpj.split("").map((ch) => ch.charCodeAt(0) - 48);
  const d1 = checkDigit(
    values.slice(0, 12),
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  if (d1 !== values[12]) return false;
  const d2 = checkDigit(
    values.slice(0, 13),
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  return d2 === values[13];
}

/** Núcleo puro, testável sem MCP: classifica e valida o documento. */
export function validateDocument(
  documento: string,
): { valido: boolean; tipo: "cpf" | "cnpj" | null } {
  if (!hasOnlyDocumentChars(documento)) return { valido: false, tipo: null };
  const normalized = normalizeCnpj(documento);
  if (CNPJ_FORMAT.test(normalized)) {
    return { valido: isValidCnpj(normalized), tipo: "cnpj" };
  }
  const digits = onlyDigits(documento);
  // CPF é só dígitos: se sobrou letra, não é CPF.
  if (digits.length === 11 && !/[A-Za-z]/.test(documento)) {
    return { valido: isValidCpf(digits), tipo: "cpf" };
  }
  return { valido: false, tipo: null };
}

export function validaCpfCnpjHandler(args: {
  documento: string;
}): CallToolResult {
  // Defesa em profundidade: revalida no handler (ver cep.ts).
  const parsed = validaInputSchema.safeParse(args);
  if (!parsed.success) {
    logTool("valida_cpf_cnpj", "erro");
    return errorResult(
      "entrada_invalida",
      "Informe um CPF com 11 dígitos ou um CNPJ com 14 caracteres (alfanumérico).",
    );
  }
  const limited = rateLimitExceeded("valida_cpf_cnpj");
  if (limited !== null) {
    logTool("valida_cpf_cnpj", "erro");
    return limited;
  }
  const result = validateDocument(parsed.data.documento);
  logTool("valida_cpf_cnpj", "ok");
  if (!result.valido && result.tipo === null) {
    return errorResult(
      "documento_invalido",
      "Informe um CPF com 11 dígitos ou um CNPJ com 14 caracteres (alfanumérico).",
    );
  }
  return okResult(result);
}

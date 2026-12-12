/**
 * Rate limiting por tool (em processo, janela deslizante).
 *
 * O brasil-mcp não tem conta nem sessão: o "cliente" aqui é o processo
 * MCP que chama as tools. Sem limite, um agente em loop (ou um cliente
 * comprometido) pode martelar as APIs públicas até tomar rate limit do
 * provedor — e o bloqueio do IP atinge todo mundo que usa o servidor.
 *
 * Limite padrão: 120 chamadas por minuto por tool. Uso legítimo fica
 * ordens de magnitude abaixo (um agente faz poucas consultas por
 * minuto); o teto só corta abuso/loop infinito. O limite pode ser
 * ajustado por variável de ambiente (sem segredo, só número):
 * `BRASIL_MCP_RATE_LIMIT_PER_MINUTE`.
 *
 * Quando o limite estoura, a tool devolve um erro estruturado
 * `{erro: "limite_de_chamadas", detalhe}` com o tempo de espera —
 * nunca quebra o servidor e nunca chama a API pública.
 */

export const RATE_LIMIT_WINDOW_MS = 60_000;

const DEFAULT_MAX_CALLS_PER_MINUTE = 120;

function readLimitFromEnv(): number {
  const raw = process.env.BRASIL_MCP_RATE_LIMIT_PER_MINUTE;
  if (raw === undefined) return DEFAULT_MAX_CALLS_PER_MINUTE;
  if (!/^\d+$/.test(raw.trim())) return DEFAULT_MAX_CALLS_PER_MINUTE;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return DEFAULT_MAX_CALLS_PER_MINUTE;
  }
  return Math.min(parsed, 10_000);
}

export const RATE_LIMIT_MAX_CALLS = readLimitFromEnv();

import { errorResult } from "./results.js";
import type { CallToolResult } from "@modelcontextprotocol/server";

/** Timestamps (ms) das chamadas recentes, por tool. */
const callsByTool = new Map<string, number[]>();

export interface RateLimitCheck {
  allowed: boolean;
  /** Segundos até a janela liberar (0 quando permitido). */
  retryAfterSeconds: number;
  maxCalls: number;
}

/**
 * Registra uma chamada da `tool` e diz se ela cabe no limite.
 * Chamadas fora da janela (60 s) são descartadas.
 */
export function checkRateLimit(tool: string): RateLimitCheck {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const previous = callsByTool.get(tool) ?? [];
  const recent = previous.filter((t) => t > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_CALLS) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    callsByTool.set(tool, recent);
    return {
      allowed: false,
      retryAfterSeconds,
      maxCalls: RATE_LIMIT_MAX_CALLS,
    };
  }
  recent.push(now);
  callsByTool.set(tool, recent);
  return { allowed: true, retryAfterSeconds: 0, maxCalls: RATE_LIMIT_MAX_CALLS };
}

/** Só para testes (e para desligamento limpo): zera os contadores. */
export function resetRateLimits(): void {
  callsByTool.clear();
}

/**
 * Guarda de rate limit para o início de um handler de tool: devolve
 * `null` quando a chamada cabe no limite, ou o erro estruturado
 * `{erro: "limite_de_chamadas"}` quando o limite estourou.
 */
export function rateLimitExceeded(tool: string): CallToolResult | null {
  const check = checkRateLimit(tool);
  if (check.allowed) return null;
  return errorResult(
    "limite_de_chamadas",
    `Limite de ${String(check.maxCalls)} chamadas por minuto atingido para a tool ${tool}. Aguarde ${String(check.retryAfterSeconds)} s e tente novamente.`,
  );
}

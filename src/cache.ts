/**
 * Cache curto em memória (TTL de 5 minutos) para CEP, CNPJ, feriados e
 * câmbio. Evita martelar as APIs públicas quando o agente repete a
 * mesma consulta — e é a única persistência do projeto: nada é salvo
 * em disco, nada sai da memória do processo.
 *
 * A chave inclui a tool e os argumentos normalizados, então consultas
 * diferentes nunca colidem.
 */
export const CACHE_TTL_MS = 5 * 60 * 1000;

interface Entry {
  expiresAt: number;
  value: unknown;
}

class MemoryCache {
  private readonly store = new Map<string, Entry>();

  get(key: string): unknown {
    const entry = this.store.get(key);
    if (entry === undefined) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: unknown, ttlMs: number = CACHE_TTL_MS): void {
    this.store.set(key, { expiresAt: Date.now() + ttlMs, value });
  }

  /** Só para testes e para desligamento limpo. */
  clear(): void {
    this.store.clear();
  }
}

/** Instância única usada por todas as tools. */
export const cache = new MemoryCache();

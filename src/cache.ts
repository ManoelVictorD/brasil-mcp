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

/**
 * Teto de entradas: sem ele, chaves distintas (CEP/CNPJ/ano) crescem
 * o Map sem fim — um cliente em loop com entradas sempre novas vira
 * negação de serviço por memória. 1000 entradas cabem folgadas no uso
 * legítimo (o TTL de 5 min já expira as antigas) e, ao encher, a
 * entrada mais antiga sai (FIFO, ordem de inserção do Map).
 */
export const MAX_CACHE_ENTRIES = 1000;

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
    // Clone: quem muta o resultado não envenena o cache.
    return structuredClone(entry.value);
  }

  set(key: string, value: unknown, ttlMs: number = CACHE_TTL_MS): void {
    if (!this.store.has(key) && this.store.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { expiresAt: Date.now() + ttlMs, value: structuredClone(value) });
  }

  /** Só para testes e para desligamento limpo. */
  clear(): void {
    this.store.clear();
  }
}

/** Instância única usada por todas as tools. */
export const cache = new MemoryCache();

/** Misses concorrentes da mesma chave compartilham uma única busca. */
const inflight = new Map<string, Promise<unknown>>();

export function coalesce<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing.then((v) => structuredClone(v));
  const promise = loader();
  inflight.set(key, promise as Promise<unknown>);
  return promise
    .then((v) => structuredClone(v))
    .finally(() => {
      if (inflight.get(key) === (promise as Promise<unknown>)) inflight.delete(key);
    });
}

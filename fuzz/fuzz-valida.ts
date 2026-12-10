// A46 — fuzzing da validação de documento do MCP (fast-check) (baseline v2.9).
//
// O alvo é `validateDocument` (src/tools/valida.ts), o núcleo puro da tool
// `valida_cpf_cnpj`: recebe o documento que o cliente MCP envia (entrada
// não confiável) e classifica/valida CPF e CNPJ. O fuzzer exige que ele
// NUNCA lance exceção e sempre devolva `{ valido: boolean, tipo }` dentro
// do outputSchema da tool. Os schemas de entrada das tools também são
// fuzzados com JSON arbitrário: `safeParse` nunca lança.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  validaInputSchema,
  validaOutputSchema,
  validateDocument,
} from '../src/tools/valida';
import { cepInputSchema } from '../src/tools/cep';

const RUNS = Number(process.env.FUZZ_RUNS ?? 1000);

const digitsArb = (min: number, max: number) =>
  fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: min, maxLength: max });

const formattedDocArb = fc.oneof(
  digitsArb(1, 18),
  fc
    .tuple(digitsArb(3, 3), digitsArb(3, 3), digitsArb(3, 3), digitsArb(2, 2))
    .map(([a, b, c, d]) => `${a}.${b}.${c}-${d}`),
  fc
    .tuple(digitsArb(2, 2), digitsArb(3, 3), digitsArb(3, 3), digitsArb(4, 4), digitsArb(2, 2))
    .map(([a, b, c, d, e]) => `${a}.${b}.${c}/${d}-${e}`),
);

describe('fuzz: validateDocument', () => {
  it('nunca lança exceção e sempre devolve o formato do outputSchema', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ maxLength: 100 }), formattedDocArb),
        (raw) => {
          const result = validateDocument(raw);
          expect(typeof result.valido).toBe('boolean');
          expect(['cpf', 'cnpj', null]).toContain(result.tipo);
          expect(validaOutputSchema.safeParse(result).success).toBe(true);
          // Invariante: documento com 11 dígitos só é cpf; com 14, só cnpj.
          const digits = raw.replace(/\D/g, '');
          if (digits.length === 11) expect(result.tipo).toBe('cpf');
          if (digits.length === 14) expect(result.tipo).toBe('cnpj');
          if (digits.length !== 11 && digits.length !== 14) {
            expect(result).toEqual({ valido: false, tipo: null });
          }
        },
      ),
      { numRuns: RUNS },
    );
  });

  it('safeParse dos schemas de entrada nunca lança em JSON arbitrário', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (raw) => {
        for (const schema of [validaInputSchema, cepInputSchema]) {
          const result = schema.safeParse(raw);
          expect(typeof result.success).toBe('boolean');
        }
      }),
      { numRuns: RUNS },
    );
  });
});

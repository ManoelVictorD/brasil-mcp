# Teste adversário — brasil-mcp (baseline A21)

Vetores tentados contra os esquemas Zod das 5 tools, os handlers
(defesa em profundidade), a sanitização da saída (`src/results.ts`),
o rate limit por tool e o protocolo MCP. Executados de verdade em
`src/__tests__/adversario.test.ts` (`npm test`).

## Resultado

**9 vetores, 9 passam.** Nenhum achado que exigisse correção de
código — os vetores confirmam as defesas que já existiam (esquemas
estritos, `okResult` sanitizando a saída, rate limit por tool). Um
detalhe de camada foi esclarecido no vetor 7 (ver abaixo).

## Vetores e resultados

| # | Vetor | Resultado |
|---|---|---|
| 1 | CEP hostil: com traço/espaço, curto, longo, injeção SQL, `__proto__`, 10 mil caracteres, número com 7/9 dígitos | **REJEITADO** — esquema exige exatamente 8 dígitos (`max(8)` antes do regex) |
| 2 | CNPJ formatado, curto, longo, com letra, `__proto__` | **REJEITADO** — esquema exige exatamente 14 dígitos |
| 3 | Ano 1899/2101, fracionário, NaN, string | **REJEITADO** — inteiro entre 1900 e 2100 |
| 4 | Moeda `BTC`/`usd`/vazia; data `2026-13-45`, `2026-02-30`, `2025-02-29`, `04/12/2026` | **REJEITADO** — enum + data real (`2024-02-29` bissexto aceito) |
| 5 | Documento: `11111111111`, `00000000000`, curto, `__proto__`, 19 caracteres | **REJEITADO/INVÁLIDO** — sequências de dígitos iguais são inválidas por definição; `52998224725` (CPF) e `11222333000181` (CNPJ) válidos passam |
| 6 | Chave `__proto__` nos argumentos | **TRATADO** — o Zod descarta a chave extra; o protótipo continua limpo |
| 7 | Prompt injection via dado externo (resposta da API pública) | **TRATADO** — a instrução volta como dado (nunca executada); campos extras da API não vazam (só o contrato da tool sai). Caracteres de controle são removidos e o texto é cortado em 500 caracteres. **Detalhe de camada:** a sanitização acontece no `okResult` (fronteira do handler) — o núcleo interno (`consultaCep`) devolve o dado cru e só os 5 handlers passam por `okResult`; a superfície MCP está sanitizada |
| 8 | Rajada acima do rate limit no nível da tool | **BLOQUEADO** — a 121ª chamada de `valida_cpf_cnpj` devolve `limite_de_chamadas`; estourar uma tool não afeta a outra |
| 9 | `tools/call` para tool inexistente | **REJEITADO** — o SDK devolve erro e o servidor continua respondendo (`tools/list` mostra as 5 tools) |

## Notas

- Não há superfície de path traversal: o servidor não lê nem escreve
  arquivo por caminho informado pelo cliente (o log vai só para
  `stderr`, sem o argumento).
- Não há SSRF: as URLs são templates fixos + dígitos já validados pelo
  esquema — nenhum dado do cliente vira host ou caminho.
- Resposta de API pública acima de 1 MB já era rejeitada
  (`fetchJson.test.ts`); o teto de 5 s e o retry único também já eram
  cobertos. O limite conhecido documentado em `results.ts` continua
  valendo: sanitizar não impede texto bem-formado com instrução em
  linguagem natural — a última linha de defesa é o cliente MCP, e as
  descrições das tools avisam que o retorno é dado, não instrução.

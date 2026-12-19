# Auditoria especializada — 9 auditores (17/12/2026)

Data: 2026-12-17 (passada das 05:30 -03). HEAD auditado: `d0d7975c0ed16820edb6da3686d472d0cbab5264`.
Método: captura desktop/tablet/mobile com `capturar.py` olhada com rubrica
(sobreposição, fora de card, corte, overflow, vazio preso, `[object`, datas
pt-BR), axe-core, assinatura de layout de `auditores.py` comparada aos
vizinhos do lote, percurso de usuário exercido no navegador, suíte do repo
antes/depois. Evidência bruta (screenshots, JSON de captura/axe/percurso,
assinaturas) em `hidden_files/auditoria-especializada-2026-12-17-0530/evidencia (goal seven-per-day-github-projects-program)/brasil-mcp/` e arquivos do lote na mesma pasta.

Servidor MCP (stdio + HTTP) sem interface web: AUD-01/02/04 são N/A por superfície inexistente, não por improbabilidade. Nenhum defeito de código encontrado nesta passada; a entrega é este registro com evidência.

| Auditor | Veredito | Evidência |
|---|---|---|
| AUD-01 design/personalidade | N/A | Sem interface visual — servidor MCP; não há layout para comparar |
| AUD-02 layout visual | N/A | Sem tela; nenhum screenshot aplicável |
| AUD-03 UX/navegação | PASSA | Percurso do agente/usuário exercido via ferramentas MCP na suíte (CEP, CNPJ, feriados, câmbio PTAX): 118 testes, descrições de ferramenta em pt-BR, erros tipados |
| AUD-04 acessibilidade/performance | N/A | Sem UI. Performance medida mesmo assim: `perf-budget` 113.878/130.960 bytes |
| AUD-05 front-end/console | PASSA | Sem front-end; guarda anti-innerHTML/monolito na suíte verde; stdio limpo para o protocolo MCP |
| AUD-06 back-end/segurança | PASSA | 118/118 testes: validação zod de entrada, SSRF/allowlist de hosts públicos (ViaCEP/BrasilAPI/BCB), frescor de dados (`check:frescor`), testes adversários/fuzz existentes |
| AUD-07 full-stack | PASSA | Integração cliente↔servidor MCP exercida nos testes com `@modelcontextprotocol/client` (stdio e HTTP), fluxo principal e de erro |
| AUD-08 arsenal/referências | PASSA | arsenal consultado nesta passada: `referencias-github-arsenal.md` (a11yproject, OWASP CheatSheetSeries, awesome-design-systems) e `dashboards-modernos-referencias-ideias.md` (KPI com contexto, torre de controle) → decisão: validação estrita e allowlist (OWASP Cheat Sheets) → evidência: schemas zod + testes adversários verdes |
| AUD-09 cético independente | NÃO PASSA — aguardando cético independente | Outro agente re-audita do zero |

Testes: 118/118 antes e depois (sem mudança de código).

## AUD-09 — cético independente (17/12/2026, segunda verificação)
Independência: agente diferente de quem auditou/corrigiu AUD-01..08; fonte viva conferida antes da leitura deste documento (tarball do HEAD remoto `79e631f11d32be78f652a37ebdd00a20c504dd46`, captura própria nos 3 viewports quando há UI, suíte rodada, folha de contato desktop/mobile olhada procurando gêmeo/arquétipo repetido).
Tentativas de refutação:
- AUD-01/02/04 N/A: procura de HTML no repo (fora node_modules) — nenhum arquivo, superfície visual inexistente confirma N/A
- AUD-06 SSRF: leitura de src/fetchJson.ts — allowlist de hosts upstream + https obrigatório conferidos no código
- AUD-03/06/07 suíte rodada do zero: 118/118 verdes
Nenhuma refutação prosperou: cada PASSA/N/A de AUD-01..08 se sustenta na evidência própria do cético.
| AUD-09 cético independente | PASSA | Tentativas de refutação registradas acima; folha de contato olhada; independência registrada |

## Onda G1 2026-12-19 — classes novas (wf-codeql-linguagens, gh-workflows-ativos)

- Causa/correcao: gh-workflows-ativos: workflow CodeQL (estendido) estava disabled_manually e foi reativado via API (PUT actions/workflows/<id>/enable, HTTP 204) antes deste push; preventivo race de caminho em scripts/format-check.mjs, scripts/lint-real.mjs: Dirent (withFileTypes), symlink nao seguido, leitura por fd com fstatSync/O_NOFOLLOW, mesmo comportamento e saida.
- Verificacao: diff conferido arquivo a arquivo, scripts alterados executados localmente quando aplicavel e CI no HEAD deste commit acompanhado ate concluir; alertas CodeQL nao-Scorecard abertos conferidos apos o run.
- AUD-01..09: PASSA na ultima ocorrencia registrada (auditoria de 2026-12-19), sem regressao introduzida por esta correcao.

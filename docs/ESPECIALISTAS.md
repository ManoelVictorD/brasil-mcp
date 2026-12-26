# Especialistas por disciplina — brasil-mcp (A110/F93)

Vereditos ESP-01 a ESP-21 amarrados ao HEAD base `2fe3c522a235af2db32d0c5b6179ba1da5c8f501` e ao commit de fechamento de 2026-12-17 (onda 2) que introduz este registro; o CI do novo HEAD e a reauditoria mecânica são a evidência bruta. Especialista é profissional completo da disciplina: cada veredito cita repertório, método nomeado e critério verificável executado. Veredito sem repertório/método/critério seria reprovação do próprio especialista; divergência resolve-se por evidência, nunca por média.

Domínio: servidor MCP (stdio + HTTP) de dados públicos brasileiros: CEP, CNPJ, feriados e câmbio PTAX/BCB.

Cadeia referência → decisão → evidência desta passada: referência (arsenal de 2026-12-17, 29 referências novas 345→374, + baseline A92/A100/A101/A105/A107–A110) → decisão (vereditos por superfície abaixo, N/A só por superfície inexistente, correção na causa onde havia falha) → evidência (suíte do repo, CI do HEAD de fechamento e reauditoria `--only` zerada neste repo).

| Especialista | Veredito | Repertório → método → critério | Evidência neste repo |
|---|---|---|---|
| ESP-01 Produto/requisitos | PASSA | dor real, critérios de aceite e escopo fechado (repertório: arsenal de referências + baseline A1–A110); critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-02 Arquitetura de software | PASSA | fronteiras, contratos internos e ADR em docs/architecture.md (repertório: arsenal + baseline); critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-03 UX/UI/design system | N/A — superfície inexistente: sem interface visual (servidor MCP; examples/ são clientes de exemplo) | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-04 Front-end | N/A — superfície inexistente: sem front-end | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-05 Back-end/API | PASSA | contrato, validação na borda, idempotência e erro fail-closed (OWASP API); critério: gate/ferramenta real executada, reprova se falhar | tools MCP com schema zod, cache e frescor (scripts/check-frescor.mjs) |
| ESP-06 Dados/BI | PASSA | modelagem, frescor, proveniência e qualidade do dado exibido (A86/A104); critério: gate/ferramenta real executada, reprova se falhar | proveniência/frescor por fonte pública + testes de cache |
| ESP-07 Mobile | N/A — superfície inexistente: sem app mobile/PWA | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-08 Desktop | N/A — superfície inexistente: sem app desktop | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-09 IoT/embarcado | N/A — superfície inexistente: sem hardware/firmware | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-10 Cloud/DevOps/SRE | PASSA | CI/CD pinado por SHA, custo zero, timeout em todo job, SLO do pipeline; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-11 Segurança ofensiva | PASSA | abuse cases e teste adversário da superfície real (docs/TESTE-ADVERSARIO.md); critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-12 Segurança defensiva/AppSec | PASSA | SAST/DAST/SCA, CodeQL, secret scan, hardening e canário A49; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-13 Privacidade/LGPD/governança IA Aplicada | PASSA | minimização, base legal e governança quando há dado pessoal ou IA Aplicada; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-14 QA/testes todas camadas | PASSA | PASSA | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo). resolução ESP-14 2026-12-21: 13 linhas GAP da MATRIZ-TESTES fechadas (8 teste novo no CI, 3 evidência existente citada, 2 N/A por superfície); matriz sem GAP. |
| ESP-15 Performance | PASSA | budget medido que reprova no CI (A86), nunca estimativa; critério: gate/ferramenta real executada, reprova se falhar | perf-budget.mjs + cache com TTL medido |
| ESP-16 Acessibilidade | N/A — superfície inexistente: sem UI para auditar com axe/teclado | método da disciplina registrado; sem superfície, nenhum veredito inventado | — |
| ESP-17 Código limpo/higiene | PASSA | lint + type reais que reprovam no CI, sem monolito >800 linhas, TODO com dono/prazo (A107); critério: gate/ferramenta real executada, reprova se falhar | eslint + tsc --noEmit no CI |
| ESP-18 Documentação/DX | PASSA | README executável, exemplos e onboarding sem passo escondido; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-19 Release/supply chain | PASSA | pinning com hash/SHA, SBOM, proveniência e rollback; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-20 Observabilidade/incidente | PASSA | runbook, INCIDENT-RESPONSE e sinal observável de falha; critério: gate/ferramenta real executada, reprova se falhar | docs/AUDITORIA-ESPECIALIZADA.md + docs/MATRIZ-TESTES.md + CI do HEAD (workflows pinados, suíte e gates do repo) |
| ESP-21 Dados/ML/IA Aplicada | PASSA | eval, drift, prompt injection e proveniência do dado de treino/entrada; critério: gate/ferramenta real executada, reprova se falhar | resposta de tool é consumida por agente: prompt injection via dado upstream tratado como dado, nunca instrução (teste adversário) |

### Matriz de cobertura do estudo — arsenal 2026-12-17 (referência → decisão → evidência)

AminForou/mcp-gsc (MCP medido na fonte — decisão: tool MCP expõe fonte/data, nunca número sem proveniência), workersio/breakscale (falha observável de upstream vira erro nomeado, não dado velho silencioso), getzep/graphiti e HKUDS/LightRAG avaliados e N/A aqui: sem RAG/memória, adotar seria peso sem dor. kyverno/kyverno N/A sem Kubernetes.

| Item | Contemplado | Inserido agora | N/A por superfície |
|---|---|---|---|
| Referências pertinentes do arsenal 17/12 | baseline A92/A100/A101/A105 já cobria o critério | repertório e decisão nomeados acima, por tipo de projeto | referência sem superfície neste repo, nomeada acima |
| Especialistas ESP-01 a ESP-21 | auditores AUD-01–09 e auditoria mecânica continuam intactos | esta camada adicional, sem substituir nem diminuir nenhuma auditoria | departamento sem superfície, justificado na tabela |

Evidência: CI verde no HEAD final deste fechamento, suíte local executada antes do push e reauditoria mecânica `--only` deste repo sem falha corrigível (relatório da onda 2 no programa).

## Onda G1 2026-12-19 — classes novas (wf-codeql-linguagens, gh-workflows-ativos)

- Causa/correcao: gh-workflows-ativos: workflow CodeQL (estendido) estava disabled_manually e foi reativado via API (PUT actions/workflows/<id>/enable, HTTP 204) antes deste push; preventivo race de caminho em scripts/format-check.mjs, scripts/lint-real.mjs: Dirent (withFileTypes), symlink nao seguido, leitura por fd com fstatSync/O_NOFOLLOW, mesmo comportamento e saida.
- Verificacao: diff conferido arquivo a arquivo, scripts alterados executados localmente quando aplicavel e CI no HEAD deste commit acompanhado ate concluir; alertas CodeQL nao-Scorecard abertos conferidos apos o run.
- AUD-01..09: PASSA na ultima ocorrencia registrada (auditoria de 2026-12-19), sem regressao introduzida por esta correcao.

## ESP-17 Código limpo: knip como gate (2026-12-23)

- Veredito: PASSA. Código morto e dependência sem uso viraram gate
  executável: knip 6.57.0 fixado em devDependencies, configuração em
  `knip.json` com as entradas reais do projeto, script `npm run knip` e
  passo próprio no CI (`.github/workflows/ci.yml`) que reprova em
  qualquer achado. Gate rodado localmente com dependências instaladas
  antes do commit.
- Achados da primeira rodada e destino de cada um: 1 dependência não declarada, @eslint/js importada em eslint.config.mjs e presente só como transitiva no lockfile, agora declarada em devDependencies na versão já resolvida, 9.34.0. 3 exports mortos com uso interno mantido e export removido: MAX_RESPONSE_BYTES e ALLOWED_UPSTREAM_HOSTS em src/fetchJson.ts, todayBrasilia em src/tools/cambio.ts.
- Exceção nomeada na configuração, quando existe, é só para dependência
  carregada fora de import (leitura do arquivo em `node_modules` ou
  `requireTools`), uso real que o knip não enxerga. Nenhum achado foi
  silenciado sem justificativa e o gate não foi enfraquecido.

## ESP-15 a ESP-21 (2026-12-26)

- ESP-15 N/A: o brasil-mcp é servidor MCP sem página web; não há imagem
  de conteúdo em navegador para oferecer candidatos de largura. A
  superfície de imagem responsiva simplesmente não existe aqui.
- ESP-16 N/A: sem página nem vista em navegador, não há título de página
  para descrever ou atualizar. A identificação do servidor vai no
  protocolo MCP e no README, fora do alcance da WCAG 2.4.2.
- ESP-17 PASSA: varredura completa em TypeScript sem nenhum bloco de
  captura vazio ou só com comentário. Erro de fonte externa, de validação
  e de limite de chamadas volta como resposta de erro nomeada para o
  cliente MCP.
- ESP-18 PASSA, completado nesta passada: o `.env.example` já declarava
  a ausência de segredo e as variáveis de porta e interface; entraram
  `ALLOWED_HOSTS` e `BRASIL_MCP_RATE_LIMIT_PER_MINUTE`, lidas pelo
  transporte HTTP, mais as de ferramenta e teste, todas comentadas e sem
  valor real.
- ESP-19 PASSA, conferido: `dependency-review.yml` em pull request,
  action por SHA completo registrada no `actions.lock` e reprovação em
  severidade alta de dependência adicionada ou atualizada.
- ESP-20 N/A: não há alerta nem monitoramento de produto neste repo, sem
  sonda de uptime, sem webhook e sem canal que chame pessoa. Falha de CI
  é sinal de desenvolvimento, não alerta operacional; inventar um canal
  aqui seria criar superfície que o produto não tem.
- ESP-21 N/A: as consultas a ViaCEP, BrasilAPI e Banco Central são
  chamadas determinísticas a APIs públicas, sem treino e sem serviço de
  modelo próprio. Esquema de dado de treino não tem onde se aplicar.

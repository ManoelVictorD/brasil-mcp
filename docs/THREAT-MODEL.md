# Modelo de ameaça — brasil-mcp

Curto, porque o projeto é pequeno — mas o ativo aqui é sério: **a confiança do agente**. Uma tool que mente sobre CNPJ é pior que nenhuma: o agente toma decisão de negócio com dado errado e o usuário não percebe.

## Ativos

| Ativo | Por que importa |
|---|---|
| **Veracidade dos dados** (CEP, CNPJ, feriados, câmbio) | O agente decide com base neles; dado errado vira prejuízo real |
| **Disponibilidade das APIs públicas** (ViaCEP, BrasilAPI, BCB) | Sem elas, 4 das 5 tools não funcionam |
| **Confiança do usuário no servidor** | Um servidor MCP comprometido ou descuidado vira vetor de ataque ao agente |

## Atacantes e vetores

| Atacante / vetor | O que pode fazer | Controle |
|---|---|---|
| **API pública comprometida ou com formato mudado** | Devolver dado errado ou malformado, que o agente engole como verdade | Validação Zod da resposta antes de devolver; formato inesperado vira erro, nunca dado |
| **Descrição de tool como instrução** (prompt injection via catálogo MCP) | Uma descrição maliciosa/ingênua pode instruir o modelo a agir | Descrições são dados, não instruções — só dizem o que a tool consulta e de onde vem o dado; revisão em code review |
| **HTTP sem auth exposto na internet** | Qualquer um chama as tools (só leitura de dados públicos, mas o acesso irrestrito é um abuso) | Escuta em `127.0.0.1` por padrão; README avisa explicitamente; auth é evolução documentada |
| **Resposta de API pública com conteúdo malicioso** (ex.: logradouro com instrução embutida) | O texto volta ao modelo como conteúdo de tool — vetor clássico de prompt injection indireto | Saída sanitizada (sem caracteres de controle, strings cortadas em 500 caracteres) e descrições das tools avisando que o retorno é dado, nunca instrução; o servidor devolve os dados como dados (texto JSON estruturado, sem HTML). Não há como eliminar o risco no servidor — o cliente MCP é a última linha de defesa, e o README documenta isso |
| **Abuso das APIs públicas** (martelar ViaCEP/BrasilAPI/BCB) | Rate limit do provedor, bloqueio do IP | Rate limit de 120 chamadas/min por tool + 600 req/min por IP no HTTP; cache de 5 min + no máximo 1 retry; sem chamadas em massa |
| **Loop infinito de tool calls** (agente em loop) | Milhares de chamadas por minuto; o IP é bloqueado pelo provedor | Mesmo rate limit acima: a tool devolve `limite_de_chamadas` com tempo de espera, sem tocar na API pública |
| **Resposta gigante da API pública** | Dump de megabytes vai para o contexto do agente e estoura a memória do processo | Teto de 1 MB na resposta (leitura por streaming, descarta ao passar do teto); erro estruturado, sem retry |
| **Cache sem teto** (entradas sempre novas) | Map cresce sem fim — negação de serviço por memória | Teto de 1000 entradas com expulsão FIFO da mais antiga |
| **Entrada malformada na tool** (data impossível, string gigante) | `RangeError` interno, comportamento indefinido, regex sobre string enorme | Schema Zod com tamanho máximo e faixa em todas as tools + revalidação no handler; data de câmbio precisa ser data real (1900–2100) |
| **Site malicioso chamando o HTTP local** (CSRF/DNS rebinding contra localhost) | Um site visitado pelo usuário chama `http://127.0.0.1:3000/mcp` pelo navegador dele | Sem CORS (nenhum `Access-Control-Allow-Origin`); `Origin` de host não-local é rejeitada (403); security headers em todas as respostas |
| **Push direto no main sem CI** | Código sem revisão e sem checks entra no main | Branch protection no `main`: status checks obrigatórios do CI, sem force-push, sem deleção. `enforce_admins: false` — o dono (admin) mantém bypass para os pushes via API, que são o fluxo de publicação deste projeto; a proteção vale contra deleção/force-push e contra colaboradores não-admin |
| **Segredo vazado no repo** | Não há segredo para vazar — mas um commit descuidado poderia introduzir um | Gitleaks com histórico completo no CI (bloqueante); `.env.example` vazio e documentado |
| **Dependência comprometida** (supply chain) | Código malicioso via npm | Lockfile versionado; Dependabot (npm + GitHub Actions); `npm audit` + Trivy no CI; Dependency Review em PRs (bloqueia HIGH/CRITICAL); CodeQL `security-extended` + Semgrep no CI; OSSF Scorecard semanal (somente leitura) |

## OSSF Scorecard

- Primeira execução (workflow `Scorecard`, sob demanda em 2026-12-06,
  commit `7538180`, scorecard v5.1.1): **score agregado 6,3/10**.
  - 10/10: Dangerous-Workflow, Binary-Artifacts,
    Dependency-Update-Tool (Dependabot), Security-Policy, SAST (CodeQL),
    Vulnerabilities (0 abertas), License (MIT).
  - 8/10: Token-Permissions (top-level `security-events: write` no
    codeql.yml/scorecard.yml — corrigido depois: writes no nível do job).
  - 3/10: Contributors (1 organização); 1/10: Pinned-Dependencies
    (actions por tag, não por SHA — corrigido depois nos 3 workflows
    novos; o `ci.yml` pré-existente seguia por tag até o pente fino de
    2026-12-06, que fixou TODAS as actions por SHA — ver abaixo).
  - 0/10: Code-Review (nenhum PR — pushes diretos no main),
    Maintained (repo criado há < 90 dias), Fuzzing (sem fuzzing),
    CII-Best-Practices (sem badge).
  - -1 (não pontuado): CI-Tests (sem PR), Packaging (sem publicação
    de pacote), Signed-Releases (sem releases), Branch-Protection
    (erro interno do Scorecard na 1ª execução — a proteção ainda não
    existia quando ele rodou; re-execução após ativar a proteção deve
    pontuar).
- A 1ª execução FALHOU no passo de publicação (`publish_results`):
  o webapp do OSSF rejeita (400) quando há write no topo do workflow.
  Corrigido em 2026-12-06: topo `read-all` + writes no nível do job
  (ver `scorecard.yml`); re-execução sob demanda após o fix para
  confirmar a publicação e o novo score.
- Re-execução (workflow `Scorecard`, sob demanda em 2026-12-06,
  commit `9ec1478`): **sucesso, score agregado 6,7/10** (era 6,3).
  Token-Permissions subiu de 8 para 10 (writes no nível do job) e
  Pinned-Dependencies de 1 para 4 (actions dos workflows novos fixadas
  por SHA; o `ci.yml` pré-existente seguia por tag — corrigido no pente
  fino de 2026-12-06; ver re-execução abaixo). Branch-Protection
  segue -1 por erro interno do Scorecard ("Resource not accessible by
  integration" — o token da action não lê a configuração de proteção;
  limitação do Scorecard, não do repo: a proteção está ativa e foi
  verificada por `GET /branches/main/protection`).
- Re-execução (workflow `Scorecard`, sob demanda em 2026-12-06,
  commit `502efc2`, após o fix das Actions do `ci.yml`):
  **sucesso, score agregado 6,9/10** (era 6,7). Pinned-Dependencies
  subiu de 4 para **8/10** — o que falta para 10 é o `pipCommand not
  pinned by hash`: o Semgrep é instalado via
  `pipx install semgrep==1.188.0` (sem hash — o pipx não suporta pin
  por hash). Registrado, não corrigido: trocar a instalação por
  `--require-hashes` adicionaria fragilidade ao CI por 2 pontos de
  uma métrica P2; a exigência da baseline (A17 — Actions por SHA)
  está cumprida em todos os workflows.
- O Scorecard é somente leitura (medição, não portão): um score baixo
  numa checagem vira item de melhoria registrado aqui, não falha de CI.

## O que este projeto NÃO protege (fora de escopo, declarado)

- **O cliente MCP**: o servidor não controla como o modelo interpreta os dados. A defesa contra prompt injection indireto vive no cliente.
- **A rede entre o servidor e as APIs públicas**: as 3 APIs são HTTPS; o servidor não adiciona nada (não há TLS próprio no HTTP local).
- **A máquina do usuário**: o transporte stdio roda com os privilégios do cliente MCP — o servidor não amplia privilégios, não lê arquivos e não executa nada.

## Controles resumidos

Somente leitura · sem segredo · sem persistência · validação Zod de entrada e saída (+ revalidação no handler) · timeout 5 s + 1 retry · teto de 1 MB na resposta · cache 5 min com teto de 1000 entradas · rate limit 120/min por tool + 600/min por IP no HTTP · saída sanitizada · HTTP local por padrão com security headers, sem CORS e Origin restrita · log sem argumentos · Gitleaks + Dependabot + npm audit + Trivy + Semgrep + CodeQL estendido + Dependency Review + Scorecard no CI · actions fixadas por SHA em todos os workflows (ci.yml incluído, desde 2026-12-06) · branch protection no main.

## Pente fino final — 2026-12-06 (baseline v2.1)

Auditoria item por item (A1–A28 + M1–M6), com correções aplicadas:

- **A17 (SHA pins) — corrigido:** o `ci.yml` era o único workflow com
  actions por tag (`checkout@v4`, `setup-node@v4`, `gitleaks-action@v2`,
  `upload-sarif@v3`, `trivy-action@v0.36.0`). Todas fixadas por SHA
  completo (verificado via API do GitHub em 2026-12-06); o Dependabot
  (github-actions) mantém os pins atualizados. Próxima execução do
  Scorecard deve elevar Pinned-Dependencies.
- **A14 (Node EOL) — corrigido:** o CI rodava Node 20 (EOL em
  2026-04-30). CI passado para Node 22.
- **A25 (SBOM) — corrigido:** job `sbom` no CI gera `sbom.cdx.json`
  (CycloneDX, via `npm sbom`) a cada push/PR e publica como artefato
  (retenção 90 dias). Snapshot em `sbom.cdx.json` na raiz, gerado do
  lockfile atual; regenerar o snapshot quando as dependências mudarem
  (baixar o artefato do CI).
- **A26 (plano de incidente) — corrigido:** `docs/INCIDENT-RESPONSE.md`
  com os 5 pontos (quem, conter, prazo, comunicar, registrar).
- **A5 (secret scanning) — verificado:** `secret_scanning` + push
  protection habilitados; padrões não-provedor e validity checks NÃO
  aplicáveis via API (o PATCH retorna 200 mas não aplica — registrado;
  validity checks exigem plano Team/Enterprise segundo a documentação
  do GitHub; padrões não-provedor exigem toggle na interface web).
- **A12/A15/A16/A18/A19 — verificados:** CI verde no HEAD; branch
  protection com status checks (strict, sem exigir PR); dependency
  review em PRs; Scorecard 6,7/10 registrado; CodeQL
  `security-extended` + Semgrep com SARIF.

## Correções 2026-12-07 (auditoria baseline v2.3)

- **A21 (teste adversário):** `docs/TESTE-ADVERSARIO.md` + suíte
  `src/__tests__/adversario.test.ts` (9 vetores: esquemas hostis das
  5 tools, `__proto__` nos argumentos, prompt injection via dado
  externo, rajada acima do rate limit no nível da tool, tool
  inexistente). Nenhuma correção de código necessária — as defesas já
  existiam e foram confirmadas. Detalhe de camada registrado: a
  sanitização da saída acontece no `okResult` (fronteira do handler);
  o núcleo interno devolve o dado cru.
- **zizmor:** `zizmor .github/workflows/` limpo em 2026-12-07 (job
  `zizmor` no CI); corrigidos os 7 `artipacked`
  (`persist-credentials: false` em todos os checkouts de `ci.yml`,
  `codeql.yml` e `dependency-review.yml`).
- **Dependabot:** 0 alertas abertos (verificado 2026-12-07).

## Canary token (A49) — plantado 11/12/2026

- **URL:** https://canarytokens.com/images/tags/articles/1vkt76f8mpg3d0sx0exdr9v92/payments.js — alerta para victorduarterabelo@gmail.com. Tipo URL (nunca credencial): se a URL for acessada, um alerta vai para o e-mail de monitoramento.
- **Nunca canary do tipo credencial:** tripularia o A1 (Gitleaks) e enfraqueceria a detecção de segredos reais.

## Auditoria 12/12 (passadas 3/4)
Teto de corpo HTTP contado no stream (chunked não contorna), poda/teto de IPs e Host malformado vira 400. Fetch upstream com allowlist HTTPS dos três hosts e `redirect: "error"` (sem SSRF por redirect); erro de rede sem ecoar mensagem crua. Eco de CEP/CNPJ conferido; câmbio só aceita boletim do dia pedido, ordenado por hora, cotação positiva; feriados com teto/formato/ano conferidos. Sanitização cobre C1/bidi/zero-width, chaves, profundidade e `__proto__`; cache com clone e coalescência de misses; documento com lixo ao redor não valida; limite por env estrito com teto.

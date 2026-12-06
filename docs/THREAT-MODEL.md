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

- Primeira execução (workflow `Scorecard`, sob demanda em 2026-12-06): _a preencher com o resultado após a execução — ver o run no GitHub Actions_.
- O Scorecard é somente leitura (medição, não portão): um score baixo numa
  checagem vira item de melhoria registrado aqui, não falha de CI.

## O que este projeto NÃO protege (fora de escopo, declarado)

- **O cliente MCP**: o servidor não controla como o modelo interpreta os dados. A defesa contra prompt injection indireto vive no cliente.
- **A rede entre o servidor e as APIs públicas**: as 3 APIs são HTTPS; o servidor não adiciona nada (não há TLS próprio no HTTP local).
- **A máquina do usuário**: o transporte stdio roda com os privilégios do cliente MCP — o servidor não amplia privilégios, não lê arquivos e não executa nada.

## Controles resumidos

Somente leitura · sem segredo · sem persistência · validação Zod de entrada e saída (+ revalidação no handler) · timeout 5 s + 1 retry · teto de 1 MB na resposta · cache 5 min com teto de 1000 entradas · rate limit 120/min por tool + 600/min por IP no HTTP · saída sanitizada · HTTP local por padrão com security headers, sem CORS e Origin restrita · log sem argumentos · Gitleaks + Dependabot + npm audit + Trivy + Semgrep + CodeQL estendido + Dependency Review + Scorecard no CI · branch protection no main.

# Política de segurança — brasil-mcp

## Reportar uma vulnerabilidade

Se você encontrar uma falha de segurança, **não abra uma issue pública**.
Reporte por um destes canais:

- **GitHub Security Advisories** do repositório (aba *Security* → *Report a vulnerability*), ou
- e-mail para **victorduarterabelo@gmail.com** com o assunto `[brasil-mcp] segurança`.

Responderemos em até 7 dias. Pedimos até 30 dias para corrigir antes da
divulgação pública, quando a falha exigir correção.

### Reportar um problema numa tool MCP

Vale para as 5 tools (`consulta_cep`, `consulta_cnpj`,
`feriados_nacionais`, `cambio_bcb`, `valida_cpf_cnpj`). No reporte,
informe: a tool, os argumentos usados (sem dado pessoal além do
necessário), o que o servidor devolveu e o que você esperava. Exemplos
do que queremos saber:

- uma tool aceitando uma entrada que deveria ser rejeitada (ex.: data
  impossível, documento fora do formato, string gigante);
- uma tool devolvendo dado que parece instrução para o modelo (prompt
  injection via dado externo) ou conteúdo inesperado da API pública;
- o transporte HTTP aceitando requisição de origem externa ou sem os
  security headers;
- qualquer comportamento que permita martelar as APIs públicas
  (rate limit furado) ou travar o servidor (resposta gigante, cache
  sem fim).

## O que este projeto NÃO tem

- **Nenhum segredo:** não há chave de API, token ou senha em lugar nenhum. As APIs usadas (ViaCEP, BrasilAPI, BCB) são públicas e sem autenticação. O `.env.example` é vazio e documentado.
- **Nenhuma escrita:** as 5 tools são somente leitura. Nenhuma tool escreve, deleta ou executa nada no sistema.
- **Nenhum dado persistido:** o cache vive só na memória do processo (TTL de 5 minutos, teto de 1000 entradas). Nada vai para disco.
- **Nenhum acesso a arquivo, variável de ambiente ou processo:** as tools só fazem GET nas 3 APIs públicas de leitura.

## O que este projeto TEM (e como é mitigado)

| Risco | Mitigação |
|---|---|
| Transporte HTTP sem autenticação na v1 | Escuta em `127.0.0.1` por padrão; README avisa para não expor na internet; auth é evolução documentada |
| Transporte HTTP chamado por site malicioso (CSRF/DNS rebinding contra localhost) | Sem CORS (nenhum `Access-Control-Allow-Origin`); `Origin` de outro host que não localhost/127.0.0.1/[::1] é rejeitada (403) |
| Transporte HTTP sem security headers | Todas as respostas carregam `Content-Security-Policy: default-src 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: no-store` |
| Saída de API pública como dado não confiável | Resposta validada com Zod antes de chegar ao agente; formato inesperado vira erro, não dado errado |
| Prompt injection indireto via dado externo | Descrições das tools avisam que o retorno é dado, nunca instrução; saída sanitizada (sem caracteres de controle, strings cortadas em 500 caracteres). Limite conhecido: texto bem-formado com instrução em linguagem natural só é barrado pelo cliente MCP |
| Descrição de tool como superfície de ataque | Descrições são dados, não instruções — nenhuma diz ao modelo o que fazer |
| API pública fora do ar ou lenta | Timeout de 5 s + no máximo 1 retry; erro estruturado `{erro, detalhe}` |
| API pública devolvendo resposta gigante | Teto de 1 MB lido por streaming (o corpo é descartado ao passar do teto); requisição HTTP acima de 1 MB é rejeitada (413) |
| Uso abusivo das APIs públicas / loop de tool calls | Rate limit de 120 chamadas/minuto por tool (erro `limite_de_chamadas` com tempo de espera) + 600 req/min por IP no HTTP (429 com `Retry-After`); cache de 5 min + retry único |
| Entrada inválida chegando à tool | Schema Zod em todas as tools (tipo, formato, tamanho máximo, faixa) validado pelo SDK **e** revalidado no handler (defesa em profundidade); data de câmbio precisa ser data real (1900–2100) |
| Cache crescendo sem fim (DoS de memória) | Teto de 1000 entradas, com expulsão da mais antiga (FIFO) |
| Supply chain (dependência comprometida) | Lockfile versionado; Dependabot (npm + GitHub Actions); `npm audit` + Trivy no CI; Dependency Review em PRs; CodeQL `security-extended` + Semgrep no CI; OSSF Scorecard semanal (somente leitura) |
| Push direto no main sem revisão/CI | Branch protection no `main`: status checks obrigatórios do CI, sem force-push e sem deleção do branch (o admin mantém bypass, documentado no THREAT-MODEL) |

Ver também [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md).

## Dependências

Dependabot ativo (npm + GitHub Actions). O CI roda Gitleaks com varredura
de **histórico completo** — qualquer segredo commitado por engano bloqueia
o pipeline.

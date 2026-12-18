# brasil-mcp

[![CI](https://github.com/ManoelVictorD/brasil-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/ManoelVictorD/brasil-mcp/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)

Servidor MCP com dados públicos brasileiros — **CEP, CNPJ, feriados nacionais e câmbio (PTAX do Banco Central)** — para qualquer agente de IA. Local, gratuito e aberto.

> **A dor:** um agente de IA brasileiro não tem como consultar CEP, CNPJ, feriados e câmbio — o desenvolvedor reimplementa essas consultas ou o agente simplesmente não alcança a API REST. O `brasil-mcp` resolve isso: 5 tools prontas, sem chave, sem conta, sem servidor pago.

## Tools

| Tool | O que consulta | Fonte |
|---|---|---|
| `consulta_cep` | Endereço de um CEP (logradouro, bairro, cidade, UF, IBGE) | [ViaCEP](https://viacep.com.br) |
| `consulta_cnpj` | Dados cadastrais de um CNPJ (razão social, nome fantasia, situação, município, UF, CNAE) | [BrasilAPI](https://brasilapi.com.br) |
| `feriados_nacionais` | Feriados nacionais de um ano (data, nome, tipo) | [BrasilAPI](https://brasilapi.com.br) |
| `cambio_bcb` | Cotação PTAX de USD, EUR ou GBP no Banco Central | [BCB — API Olinda](https://olinda.bcb.gov.br) |
| `valida_cpf_cnpj` | Valida os dígitos verificadores de CPF/CNPJ (puro, sem rede) | — |

Somente leitura: nenhuma tool escreve, deleta ou chama nada além das 3 APIs públicas acima. Nenhum dado é persistido — o cache vive só na memória do processo (TTL de 5 minutos).

## Rodando em 5 minutos

```bash
git clone https://github.com/ManoelVictorD/brasil-mcp.git
cd brasil-mcp
npm ci
npm run build
npm start          # transporte stdio (padrão, local)
# ou:
npm run start:http # Streamable HTTP em http://127.0.0.1:3000/mcp
```

Pré-requisito: **Node 20+**.

### Testar rápido

```bash
npm test           # 67 testes unitários + de protocolo (Vitest)
```

E com o [MCP Inspector](https://github.com/modelcontextprotocol/inspector) (2.15+) — ferramenta de desenvolvimento opcional, versão fixada abaixo e vetada em `THREAT-MODEL.md` (A36, 15/12/2026); nunca faz parte do runtime nem do CI:

```bash
npx -y @modelcontextprotocol/inspector@2.15.0 --cli node dist/stdio.js --method tools/list
npx -y @modelcontextprotocol/inspector@2.15.0 --cli node dist/stdio.js --method tools/call \
  --tool-name consulta_cep --tool-arg cep=30140071
```

## Configuração nos clientes MCP

Os arquivos prontos estão em [`examples/`](examples/) — copie o do seu cliente e ajuste o caminho absoluto de `dist/stdio.js` para onde você clonou o repositório.

### Claude Code (`examples/claude-code/mcp.json`)

```json
{
  "mcpServers": {
    "brasil-mcp": {
      "command": "node",
      "args": ["/caminho/para/brasil-mcp/dist/stdio.js"]
    }
  }
}
```

### Cursor (`examples/cursor/mcp.json`)

```json
{
  "mcpServers": {
    "brasil-mcp": {
      "command": "node",
      "args": ["/caminho/para/brasil-mcp/dist/stdio.js"]
    }
  }
}
```

### VS Code Copilot (`examples/vscode/mcp.json` — em `.vscode/mcp.json`)

```json
{
  "servers": {
    "brasil-mcp": {
      "command": "node",
      "args": ["/caminho/para/brasil-mcp/dist/stdio.js"]
    }
  }
}
```

### ChatGPT (`examples/chatgpt/mcp.json`)

O ChatGPT conecta por HTTP remoto: suba o servidor (`npm run start:http`) e aponte para ele.

```json
{
  "mcpServers": {
    "brasil-mcp": {
      "url": "http://127.0.0.1:3000/mcp",
      "transport": "http"
    }
  }
}
```

## Exemplos de uso (o que perguntar ao agente)

- "Qual o endereço do CEP 30140-071?"
- "A empresa do CNPJ 00.000.000/0001-91 está ativa? Qual o CNAE dela?"
- "Quais são os feriados nacionais de 2026?"
- "Qual a cotação do dólar PTAX de ontem?"
- "O CPF 111.444.777-35 é válido?"

## Detalhes de comportamento

- **Erros estruturados:** quando uma API pública falha, a tool devolve `{erro, detalhe}` com `isError: true` — nunca estoura exceção sem contexto. Ex.: CEP inexistente → `cep_nao_encontrado`; CNPJ inexistente → `cnpj_nao_encontrado`.
- **Câmbio em dia sem cotação:** fim de semana e feriado não têm PTAX. A tool volta no tempo até 7 dias para achar o último dia útil com cotação e devolve a data efetiva em `data` (e a data pedida em `data_solicitada`, quando diferir).
- **Câmbio sem data:** usa o dia de hoje no fuso de Brasília. A cotação devolvida é a do último boletim do dia (Fechamento).
- **Cache:** CEP, CNPJ, feriados e câmbio ficam 5 minutos em memória — a segunda chamada igual não bate na rede.
- **Timeout e retry:** toda chamada às APIs públicas tem timeout de 5 s e no máximo 1 retry (com backoff de 500 ms). HTTP 4xx não é retentado.
- **Logs:** só o nome da tool e o status (`tool=consulta_cep status=ok`). Os argumentos nunca vão para o log.
- **Validação:** a resposta de cada API pública é validada com Zod antes de chegar ao agente — se o formato mudar, a tool devolve erro em vez de dado errado.

## Segurança

> **O transporte HTTP não tem autenticação na v1.** Ele existe para uso local ou em rede confiável — o servidor escuta em `127.0.0.1` por padrão. **Não exponha a porta na internet sem autenticação.** Autenticação é uma evolução documentada (ver [`docs/architecture.md`](docs/architecture.md)).

Mais detalhes em [`SECURITY.md`](SECURITY.md) e [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md). Não há segredo neste projeto: o [`.env.example`](.env.example) é vazio e documentado — não existe chave para vazar.

## Stack

| Peça | Escolha |
|---|---|
| SDK MCP | [`@modelcontextprotocol/server` **2.4.0**](https://www.npmjs.com/package/@modelcontextprotocol/server) + `@modelcontextprotocol/node` 2.1.2 — **SDK v2, não o pacote antigo `@modelcontextprotocol/sdk` v1** |
| Runtime | Node 20+ + TypeScript |
| Validação | Zod v4 |
| HTTP cliente | `fetch` nativo (Node 20) |
| Testes | Vitest + MCP Inspector 2.15+ (manual) |
| CI | GitHub Actions (lint + testes + build + Gitleaks) |

**Atenção — versão do SDK:** a internet está cheia de tutoriais da v1 (`@modelcontextprotocol/sdk`, API antiga). Este projeto usa a v2 (`McpServer` + `registerTool` + `serveStdio` + `createMcpHandler`), conforme a [documentação oficial do MCP](https://modelcontextprotocol.io/). A revisão da spec de 2026-07-28 tornou o protocolo stateless; o handler v2 serve as duas eras (stateless nova + `initialize` legada) — o código não reimplementa protocolo.

## Arquitetura

Ver [`docs/architecture.md`](docs/architecture.md) (método em 4 passos + roadmap) e [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md).

## Próximos passos / Roadmap

Expansões v2 (fora da v1, deliberado; sem promessa de prazo):

- **Autenticação no transporte HTTP** (ex.: bearer token por variável de ambiente) para expor o servidor com segurança fora da máquina local.
- **Novas tools** (mesmo padrão: uma tool = uma fonte pública, só leitura): `consulta_feriado` por data, `consulta_bancos` (código/ISPB), `consulta_fipe` (tabela de veículos), `consulta_ddd` (municípios por DDD).
- **Rate limit por cliente** no HTTP (hoje só há o rate limit interno — cache + retry único).
- **Health detalhado** em `/health` (latência das 3 APIs públicas).
- **Publicação no npm** (`brasil-mcp`) para instalação por `npx` sem clonar o repositório.

Detalhes em [`docs/architecture.md`](docs/architecture.md).

## Licença

MIT — ver [`LICENSE`](LICENSE).

## Canário de detecção (A49)

Este repositório tem um canário de detecção (tripwire) plantado: https://canarytokens.com/stuff/feedback/articles/q3kjagcuzuzp5te988g4ck2ua/payments.js

Se essa URL for acessada, um alerta é disparado para o mantenedor — é o alarme de que alguém está sondando o repositório. Não acesse a URL do canário.


Matriz de camadas de testes (baseline A65): [docs/MATRIZ-TESTES.md](docs/MATRIZ-TESTES.md).

## Como usar

```bash
npm ci --ignore-scripts
npm start
```

Testes: rode a suíte do repositório antes de qualquer mudança (comando no `package.json`/CI). Contribuição: veja `CONTRIBUTING.md`.

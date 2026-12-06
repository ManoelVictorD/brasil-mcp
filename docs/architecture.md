# Arquitetura — brasil-mcp

Método em 4 passos (system-design-primer): contexto → containers → componentes → decisões.

## 1. Contexto

**Problema:** um agente de IA brasileiro não tem como consultar CEP, CNPJ, feriados e câmbio — o desenvolvedor reimplementa essas consultas ou o agente não alcança a API REST.

**Usuários:**

- **Desenvolvedor** que pluga o servidor no seu cliente MCP (Claude Code, Cursor, VS Code Copilot, ChatGPT) e passa a perguntar em linguagem natural.
- **Agente de IA** (o usuário final das tools): chama `tools/call` e recebe dados públicos estruturados.

**Sistemas externos (todos públicos, sem chave, só leitura):**

| Sistema | Para quê | Contrato informal |
|---|---|---|
| ViaCEP | `consulta_cep` | GET `https://viacep.com.br/ws/{cep}/json/` |
| BrasilAPI | `consulta_cnpj`, `feriados_nacionais` | GET `https://brasilapi.com.br/api/cnpj/v1/{cnpj}` e `/api/feriados/v1/{ano}` |
| BCB (Olinda/PTAX) | `cambio_bcb` | GET `.../CotacaoMoedaDia(moeda=@moeda,dataCotacao=@dataCotacao)` |

Nenhum banco de dados, nenhuma fila, nenhum serviço pago, nenhum segredo.

## 2. Containers

Um único processo Node 20+ (TypeScript), com dois transportes:

```
Cliente MCP (Claude Code, Cursor, VS Code, ChatGPT...)
  ├─ stdio ───────────► node dist/stdio.js        (filho do cliente, sem porta)
  └─ Streamable HTTP ─► node dist/http-server.js  (POST /mcp, GET /health)
       │
Servidor MCP (SDK v2, uma factory, 5 tools)
  ├─ Cache em memória (TTL 5 min)
  ├─ fetch com timeout 5 s + 1 retry
  └─ GET nas 3 APIs públicas (ViaCEP / BrasilAPI / BCB)
```

- **stdio** é o transporte padrão: o cliente inicia o processo e fala JSON-RPC por stdin/stdout. Nada é escrito em stdout além do protocolo (logs vão para stderr).
- **HTTP** é o transporte remoto: `createMcpHandler` do SDK v2 + `toNodeHandler` do `@modelcontextprotocol/node`, servido por `node:http` puro (sem framework). Escuta em `127.0.0.1:3000` por padrão.
- Os dois transportes usam a **mesma factory** (`createServer()`), e o handler do SDK serve as duas eras do protocolo (stateless 2026-07-28 e `initialize` legada) — não há reimplementação de protocolo neste repositório.

## 3. Componentes

```
src/
├─ server.ts        # factory createServer(): registra as 5 tools (Zod v4, outputSchema)
├─ stdio.ts         # entrada stdio — serveStdio(factory)
├─ http-server.ts   # entrada HTTP — createMcpHandler + toNodeHandler, rotas /mcp e /health
├─ version.ts       # nome + versão anunciados no handshake
├─ cache.ts         # MemoryCache: Map + TTL 5 min, chave = tool + argumentos
├─ fetchJson.ts     # fetch com timeout 5 s, 1 retry c/ backoff, validação Zod
├─ results.ts       # okResult / errorResult — formato único de resposta das tools
├─ log.ts           # log mínimo: tool + status (nunca os argumentos)
└─ tools/
   ├─ cep.ts        # consulta_cep (ViaCEP)
   ├─ cnpj.ts       # consulta_cnpj (BrasilAPI)
   ├─ feriados.ts   # feriados_nacionais (BrasilAPI)
   ├─ cambio.ts     # cambio_bcb (BCB PTAX, com fallback p/ o último dia útil)
   └─ valida.ts     # valida_cpf_cnpj (puro, sem rede)
```

**Fluxo de uma chamada** (`tools/call` → resposta):

1. O SDK valida os argumentos contra o `inputSchema` (Zod) — argumento inválido nem chega ao handler.
2. O handler consulta o cache (hit? retorna sem tocar na rede).
3. `fetchJson` faz o GET (timeout 5 s, 1 retry em erro transitório/5xx).
4. A resposta é validada com Zod — formato inesperado vira erro, nunca dado errado.
5. O resultado é normalizado para o contrato da tool e devolvido em texto + `structuredContent` (validado contra o `outputSchema`).
6. Qualquer falha vira erro estruturado `{erro, detalhe}` com `isError: true`; o log registra só `tool=<nome> status=ok|erro`.

**Decisões de formato que valem registrar:**

- ViaCEP devolve `"erro": "true"` como **string** para CEP inexistente — o schema aceita booleano e string (verificado contra a API real em 2026-12-06).
- BCB publica vários boletins por dia — a tool devolve o **último** (Fechamento). Em dia sem cotação, volta até 7 dias e devolve a data efetiva em `data`.
- BrasilAPI CNPJ devolve muito mais do que o contrato (QSA, sócios, endereço) — a tool filtra e devolve só os 8 campos do contrato.
- `valida_cpf_cnpj` aceita documento formatado (`111.444.777-35`) e normaliza para dígitos antes de validar.

## 4. Decisões (ADRs)

| # | Decisão | Alternativa descartada | Por quê |
|---|---|---|---|
| 1 | SDK MCP **v2** (`@modelcontextprotocol/server` 2.4.0) | `@modelcontextprotocol/sdk` v1 (1.32) | A v1 está descontinuada na prática; a v2 é o SDK vigente (verificado no npm em 2026-12-06) e serve as duas eras do protocolo |
| 2 | Sem framework HTTP (`node:http` puro) | Fastify/Express | O handler do SDK já é web-standard; um framework seria peso morto para 2 rotas |
| 3 | Cache em memória, TTL 5 min | Sem cache / Redis | Evita martelar API pública; Redis seria infra paga e desnecessária |
| 4 | Erro estruturado, nunca exceção nua | Deixar a exceção subir | O agente precisa de `{erro, detalhe}` acionável, não de stack trace |
| 5 | HTTP sem auth na v1, só em `127.0.0.1` | Auth desde a v1 | v1 é local/público; auth atrasaria o lançamento e é evolução documentada |
| 6 | `z.coerce.string()` em CEP/CNPJ/documento | `z.string()` estrito | Clientes MCP (ex.: Inspector CLI) enviam números JSON sem aspas; a coerção normaliza e o regex continua validando |
| 7 | `outputSchema` em todas as tools | Só texto | Clientes que leem `structuredContent` recebem JSON tipado e validado |

## Próximos passos / Roadmap

Expansões v2 (fora da v1, deliberado):

- **Autenticação no transporte HTTP** (ex.: bearer token por variável de ambiente) para expor o servidor com segurança fora da máquina local.
- **Novas tools** (mesmo padrão: uma tool = uma fonte pública, só leitura): `consulta_feriado` por data, `consulta_bancos` (código/ISPB), `consulta_fipe` (tabela de veículos), `consulta_ddd` (municípios por DDD).
- **Rate limit por cliente** no HTTP (hoje só há o rate limit interno — cache + retry único).
- **Health detalhado** em `/health` (latência das 3 APIs públicas).
- **Publicação no npm** (`brasil-mcp`) para instalação por `npx` sem clonar o repositório.

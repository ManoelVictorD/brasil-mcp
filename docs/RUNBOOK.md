# Runbook de operacao: brasil-mcp

Procedimento derivado do README, dos workflows em `.github/workflows/`
e de `docs/SLO.md` e `docs/ROLLBACK.md` deste repositorio. Nada aqui
foi inventado: sem endpoint, contato ou etapa que o repositorio nao
tenha.

## Escopo

Servidor MCP local, somente leitura, sem conta de usuario e sem dado
persistido: 5 tools de dados publicos brasileiros (CEP, CNPJ,
feriados nacionais e cambio PTAX) consultando ViaCEP e BrasilAPI.
Nao ha site publicado neste repositorio: a superficie operada e o
processo local do servidor, por stdio ou HTTP local.

## Subida local

Comandos do README, na raiz do repositorio:

```bash
npm ci --ignore-scripts
npm start
```

`npm start` sobe o transporte stdio (`node dist/stdio.js`, apos o
build). Para HTTP local existe `npm run start:http`
(`node dist/http-server.js`). Antes de subir, `npm run build` compila
o TypeScript e `npm test` roda a suite.

## Publicacao

Publicacao e release do repositorio: o workflow `release.yml` cuida
da release e o `ci.yml` precisa estar verde no commit. Nao ha deploy
de site: quem opera roda o servidor localmente a partir da release
ou do clone.

## Saude e verificacao

- CI de push: `ci.yml` (testes, lint, typecheck), `codeql.yml`,
  `secret-scan.yml`, `scorecard.yml`, `socket.yml`,
  `dependency-review.yml`, `fuzz.yml`, `ia-adversarial.yml` e
  `pre-commit.yml`.
- Frescor dos dados: `frescor-dados.yml` e `npm run check:frescor`.
- Mutacao agendada: `mutacao.yml`. Orcamento de tamanho:
  `npm run perf-budget`.
- Objetivo de `docs/SLO.md`: demonstracao ou servico disponivel e
  integro, com orcamento de erro mensal de 1% das verificacoes de
  uptime quando ha uptime. Falha de deteccao so fecha com recuperacao
  verificada, nunca por silencio.
- Nunca acesse a URL do canario A49, em nenhuma hipotese: ela existe
  para detectar acesso indevido, nao para teste.

## Incidente

- Fonte externa fora do ar ou mudando de contrato (ViaCEP ou
  BrasilAPI): a tool afetada falha de forma tratada; registre a
  fonte, o horario e a resposta observada, sem inventar dado de
  substituicao.
- Reporte de seguranca: canal privado de `SECURITY.md` (GitHub
  Security Advisories ou o e-mail ali publicado), com resposta em
  ate 7 dias e correcao em ate 30 dias quando exigir correcao.
- Plano completo em `docs/INCIDENT-RESPONSE.md`.
- Registre o observado, o commit em producao e o horario antes de
  corrigir. Correcao entra pelo fluxo normal, com CI verde, nunca por
  edicao direta no artefato publicado.
- Vulnerabilidade ou segredo exposto nunca vai para issue publica:
  siga o canal privado de `SECURITY.md`. Duvida de uso e bug sem
  detalhe exploravel seguem os templates citados em `SUPPORT.md`.

## Rollback

1. Identifique a ultima release ou tag boa em GitHub Releases.
2. Restaure o artefato dela sem tocar dado do usuario.
3. Verifique a demonstracao abrindo, o console limpo e a suite verde
   no commit restaurado.
4. Registre causa e correcao no CHANGELOG antes de nova release.
Servico local: voltar para a release anterior e reiniciar o
processo; nenhum dado do usuario e tocado.
Drill: exercitar este roteiro a cada release maior, como manda
`docs/ROLLBACK.md`.

# Política de segurança — brasil-mcp

## Reportar uma vulnerabilidade

Se você encontrar uma falha de segurança, **não abra uma issue pública**.
Reporte por um destes canais:

- **GitHub Security Advisories** do repositório (aba *Security* → *Report a vulnerability*), ou
- e-mail para **victorduarterabelo@gmail.com** com o assunto `[brasil-mcp] segurança`.

Responderemos em até 7 dias. Pedimos até 30 dias para corrigir antes da
divulgação pública, quando a falha exigir correção.

## O que este projeto NÃO tem

- **Nenhum segredo:** não há chave de API, token ou senha em lugar nenhum. As APIs usadas (ViaCEP, BrasilAPI, BCB) são públicas e sem autenticação. O `.env.example` é vazio e documentado.
- **Nenhuma escrita:** as 5 tools são somente leitura. Nenhuma tool escreve, deleta ou executa nada no sistema.
- **Nenhum dado persistido:** o cache vive só na memória do processo (TTL de 5 minutos). Nada vai para disco.
- **Nenhum acesso a arquivo, variável de ambiente ou processo:** as tools só fazem GET nas 3 APIs públicas de leitura.

## O que este projeto TEM (e como é mitigado)

| Risco | Mitigação |
|---|---|
| Transporte HTTP sem autenticação na v1 | Escuta em `127.0.0.1` por padrão; README avisa para não expor na internet; auth é evolução documentada |
| Saída de API pública como dado não confiável | Resposta validada com Zod antes de chegar ao agente; formato inesperado vira erro, não dado errado |
| Descrição de tool como superfície de ataque | Descrições são dados, não instruções — nenhuma diz ao modelo o que fazer |
| API pública fora do ar ou lenta | Timeout de 5 s + no máximo 1 retry; erro estruturado `{erro, detalhe}` |
| Uso abusivo das APIs públicas | Cache de 5 min + retry único; sem chamadas em massa |

Ver também [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md).

## Dependências

Dependabot ativo (npm + GitHub Actions). O CI roda Gitleaks com varredura
de **histórico completo** — qualquer segredo commitado por engano bloqueia
o pipeline.

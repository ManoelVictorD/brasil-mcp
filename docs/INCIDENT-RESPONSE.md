# Resposta a incidente — brasil-mcp (baseline A26)

Plano curto para quando uma vulnerabilidade ou incidente for encontrado
neste repositório. O projeto é um servidor MCP local, somente leitura,
sem conta de usuário e sem dado persistido — o plano é proporcional a
esse escopo.

## 1. Quem age

- **Mantenedor:** Manoel Victor Duarte (victorduarterabelo@gmail.com).
- Reportes chegam por GitHub Security Advisory ou pelo e-mail acima
  (ver `SECURITY.md` — resposta em até 7 dias, correção em até 30 dias).

## 2. Como conter

| Situação | Contenção imediata |
|---|---|
| Segredo commitado por engano | Revogar/girar o segredo no provedor; remover do histórico com `git filter-repo` + force-push via API (nunca só `git revert`); Gitleaks + push protection bloqueiam a reentrada |
| Dependência vulnerável (HIGH/CRITICAL) | Travar a versão no lockfile ou subir para a corrigida; se não houver fix, registrar exceção no THREAT-MODEL (§5) e monitorar o advisory |
| Tool devolvendo dado errado/malicioso | Desabilitar a tool no `server.ts` (não registrar a tool) e publicar correção; avisar nas notas da release |
| Transporte HTTP exposto na rede | O servidor só ouve em `127.0.0.1` por padrão; se exposto, parar o processo e revisar `HOST`/`PORT` antes de religar |

## 3. Prazos

- **P0 (vazamento de segredo, RCE, dado errado em produção):** conter em até **24 h**.
- **P1 (HIGH/CRITICAL em dependência):** corrigir na próxima janela de trabalho.
- **P2 (demais):** próximo ciclo, com registro no THREAT-MODEL.

## 4. Como comunicar

- Usuários do servidor: nota na release + atualização do README/THREAT-MODEL.
- Quem reportou: resposta no canal do reporte (Advisory/e-mail), com
  crédito se desejar, após a correção (divulgação coordenada — ver
  `SECURITY.md`).
- Sem dado de usuário envolvido (o servidor não persiste nada), não há
  notificação de titular (LGPD) a fazer.

## 5. Como registrar

- Post-mortem curto no fim de `docs/THREAT-MODEL.md`: o que aconteceu,
  o que foi feito, o que mudou para não repetir. O CI tem que estar
  verde após a correção (A12) antes de qualquer declaração de resolvido.

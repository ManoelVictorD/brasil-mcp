# Exemplos de configuração por cliente MCP

Copie o arquivo do seu cliente e ajuste o caminho absoluto de
`dist/stdio.js` para onde você clonou o repositório (depois de
`npm install && npm run build`).

| Cliente | Arquivo | Onde colocar |
|---|---|---|
| Claude Code | `claude-code/mcp.json` | `~/.claude.json` (seção `mcpServers`) ou `mcp.json` do projeto |
| Cursor | `cursor/mcp.json` | `~/.cursor/mcp.json` |
| VS Code Copilot | `vscode/mcp.json` | `.vscode/mcp.json` do workspace (note a chave `servers`, não `mcpServers`) |
| ChatGPT | `chatgpt/mcp.json` | Conector MCP (HTTP) — exige o servidor HTTP rodando (`npm run start:http`) |

O transporte HTTP (`http://127.0.0.1:3000/mcp`) é local e sem autenticação
na v1 — não exponha a porta na internet.

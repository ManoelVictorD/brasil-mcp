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
| **Resposta de API pública com conteúdo malicioso** (ex.: logradouro com instrução embutida) | O texto volta ao modelo como conteúdo de tool — vetor clássico de prompt injection indireto | O servidor devolve os dados como dados (texto JSON estruturado, sem HTML); não há como eliminar o risco no servidor — o cliente MCP é a última linha de defesa, e o README documenta isso |
| **Abuso das APIs públicas** (martelar ViaCEP/BrasilAPI/BCB) | Rate limit do provedor, bloqueio do IP | Cache de 5 min + no máximo 1 retry; sem chamadas em massa |
| **Segredo vazado no repo** | Não há segredo para vazar — mas um commit descuidado poderia introduzir um | Gitleaks com histórico completo no CI (bloqueante); `.env.example` vazio e documentado |
| **Dependência comprometida** (supply chain) | Código malicioso via npm | Lockfile versionado; Dependabot; `npm audit` no CI; dependências mínimas (SDK oficial + Zod) |

## O que este projeto NÃO protege (fora de escopo, declarado)

- **O cliente MCP**: o servidor não controla como o modelo interpreta os dados. A defesa contra prompt injection indireto vive no cliente.
- **A rede entre o servidor e as APIs públicas**: as 3 APIs são HTTPS; o servidor não adiciona nada (não há TLS próprio no HTTP local).
- **A máquina do usuário**: o transporte stdio roda com os privilégios do cliente MCP — o servidor não amplia privilégios, não lê arquivos e não executa nada.

## Controles resumidos

Somente leitura · sem segredo · sem persistência · validação Zod de entrada e saída · timeout 5 s + 1 retry · cache 5 min · log sem argumentos · HTTP local por padrão · Gitleaks + Dependabot no CI.

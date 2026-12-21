# Produto — brasil-mcp

Servidor MCP com dados públicos brasileiros — CEP, CNPJ, feriados e câmbio (BCB). Local, gratuito e aberto.

## Persona
Quem sente a dor que este projeto resolve, no contexto de uso real
descrito no README. Sem persona inventada além do uso documentado.

## Métrica de sucesso
A tarefa principal conclui sem erro e sem vazamento: suíte verde,
console limpo, demonstração abrindo e fluxo principal executável de
ponta a ponta por um usuário novo seguindo o "Como usar".

## Critérios de aceite
- Fluxo principal funciona como documentado, com estados de erro claros.
- Nenhum dado sai do dispositivo/serviço sem necessidade declarada
  (ver PRIVACY.md quando aplicável).
- Acessível por teclado, com foco visível e movimento reduzido.
- Regressão coberta por teste automatizado no CI.

## Árvore de oportunidade e solução (OST)

Método de Teresa Torres (Product Talk), registrado em 2026-12-21 na
passada ESP-01. A North Star já declarada neste documento é a tarefa
principal concluir sem erro e sem vazamento; aqui ela se mede, como
definição registrada e sem telemetria, pelas consultas respondidas com
sucesso nas sessões de teste de protocolo e pela suíte verde no CI. O
servidor não persiste dado de consulta, então nenhuma contagem de uso
real é coletada.

Resultado mensurável buscado: um agente de IA brasileiro responde com
CEP, CNPJ, feriado ou câmbio conferidos na fonte pública, sem o
desenvolvedor reimplementar cada consulta e sem chave, conta ou
servidor pago no caminho.

Oportunidades do cliente, derivadas da dor documentada no README:

1. O agente não alcança a API REST pública e inventa ou omite o dado
   brasileiro que a tarefa pede.
2. Cada projeto reimplementa as mesmas consultas de CEP, CNPJ, feriados
   e câmbio, com tratamento de erro refeito do zero.
3. Dado público brasileiro muda de formato entre fontes, e o agente
   recebe resposta inconsistente conforme a origem.

Soluções comparadas para a oportunidade principal (a primeira):

| Solução | Como atacaria | Decisão e motivo |
|---|---|---|
| Servidor MCP local com 5 tools somente leitura sobre as APIs públicas (adotada) | Expõe consulta_cep, consulta_cnpj, feriados_nacionais, cambio_bcb e valida_cpf_cnpj no protocolo que o agente já fala, com cache só em memória | Adotada: resolve dentro do fluxo do agente, sem chave nem custo, e a superfície somente leitura limita o risco |
| Biblioteca de cliente REST para cada linguagem | Pacote instalável com funções de consulta para o código do desenvolvedor | Descartada: ajuda quem programa, mas não o agente em tempo de conversa, que é onde a dor aparece |
| Serviço hospedado com conta e chave de API | Endpoint pago ou gratuito com cadastro, mantido por terceiros | Descartada: cria dependência, conta e custo para dado que já é público e gratuito na fonte |

Teste de suposição antes da próxima evolução: a suposição mais arriscada
é que 5 tools bem descritas bastam para o agente escolher a consulta
certa sem orientação extra. Antes de adicionar tool nova, testar com o
MCP Inspector e com clientes reais de exemplo (Claude Code, Cursor e
VS Code Copilot) um roteiro fixo de perguntas de CEP, CNPJ, feriado e
câmbio. Limiar declarado como hipótese, antes do teste: pelo menos 9
de 10 perguntas chamam a tool correta na primeira tentativa e citam o
dado retornado sem inventar complemento. Abaixo disso, melhora-se a
descrição das tools antes de ampliar o catálogo.

## Classificação de Kano das funcionalidades

Método de Kano e outros (1984), baseline A158. Origem: hipótese
registrada com evidência do README e das tools reais, sem amostra de
usuários; coeficientes só com amostra futura do par de perguntas
funcional e disfuncional. Regra de decisão: obrigatória incompleta
reprova o lançamento; indiferente e reversa não entram sem
justificativa registrada.

| Funcionalidade | Classe | Justificativa |
|---|---|---|
| As 4 consultas às fontes públicas (ViaCEP, BrasilAPI e BCB) respondendo no protocolo MCP | Obrigatória | É a promessa inteira; tool que não responde faz o agente voltar a inventar |
| Somente leitura, sem escrita nem persistência, cache só em memória com TTL de 5 minutos | Obrigatória | Sem esse limite, instalar o servidor vira risco para quem só queria consultar |
| Validação de dígitos de CPF e CNPJ sem rede | Desempenho | Quanto mais rápida e certa, menos consulta inútil sai para a rede |
| Transporte stdio local e Streamable HTTP em 127.0.0.1 | Desempenho | Cobrir os dois modos decide em quantos clientes o servidor entra sem adaptação |
| Arquivos de configuração prontos por cliente em examples/ | Atrativa | Quem esperava montar JSON na mão encontra o caminho pronto e adota mais rápido |
| Erro nomeado quando a fonte pública cai, sem inventar dado | Atrativa | A honestidade do erro surpreende positivamente quem já viu agente completar lacuna |
| Tool de escrita, por exemplo atualizar cadastro a partir do agente | Reversa | Quebra o somente leitura que justifica instalar sem medo; fora |
| Conta, chave de API e painel de uso | Indiferente | Não melhora a consulta e adiciona atrito; fora enquanto a fonte for pública e gratuita |

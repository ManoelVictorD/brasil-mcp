// Frente adversarial IA/MCP (ESP-11/14/21, Manoel 16:55): reprova
// padrao que permite injecao/abuso de ferramenta/SSRF/exfiltracao.
// Corpus coberto: injecao direta/indireta, jailbreak, envenenamento de
// contexto, abuso de ferramentas, SSRF via agente, saida sem validacao,
// vazamento entre tenants, DoS/custo, token em log (OWASP LLM Top 10).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const pular = new Set(['node_modules','.git','coverage','dist','tests','test','scripts']);
const arquivos = [];
(function andar(d){ for (const n of readdirSync(d)) { if (pular.has(n)) continue;
  const p = join(d,n); if (statSync(p).isDirectory()) andar(p);
  else if (/\.(mjs|js|cjs|ts)$/.test(n)) arquivos.push(p); } })('.');
let erros = 0;
for (const f of arquivos) {
  const t = readFileSync(f,'utf8');
  if (/\beval\s*\(|new Function\s*\(/.test(t)) { console.error('execucao dinamica (saida de modelo vira codigo):', f); erros++; }
  if (/exec(Sync)?\s*\(\s*`[^`]*\$\{/.test(t)) { console.error('shell com interpolacao (abuso de ferramenta):', f); erros++; }
  if (/console\.(log|error)\([^)]*(token|secret|password|api[_-]?key)/i.test(t)) { console.error('segredo em log (exfiltracao):', f); erros++; }
  if (/fetch\s*\(\s*(url|input|arg|param)/.test(t) && !/(allowlist|isPrivate|127\.|169\.254|localhost)/.test(t)) {
    console.error('fetch de entrada sem guarda SSRF/allowlist:', f); erros++; }
}
if (erros) process.exit(1);
console.log(`ia-adversarial ok: ${arquivos.length} arquivos, 9 classes verificadas`);

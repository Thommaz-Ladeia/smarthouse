/* eslint-disable @typescript-eslint/no-require-imports */
// Servidor MCP mínimo para testes: ecoa os argumentos; 'die' encerra o processo.
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.id === undefined) return;
  const send = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  if (msg.method === 'initialize') return send({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'echo', version: '1' } });
  if (msg.method === 'tools/list') return send({ tools: [{ name: 'echo', description: 'eco', inputSchema: { type: 'object' } }] });
  if (msg.method === 'tools/call') {
    if (msg.params.name === 'die') process.exit(1);
    if (msg.params.name === 'fail') return send({ content: [{ type: 'text', text: 'falhou' }], isError: true });
    return send({ content: [{ type: 'text', text: JSON.stringify(msg.params.arguments) }] });
  }
});

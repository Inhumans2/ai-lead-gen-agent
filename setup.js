#!/usr/bin/env node
/**
 * One-time setup: saves your API keys to .env
 * Run: node setup.js
 */
import readline from 'readline';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, '.env');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(res => rl.question(q, res));

console.log('\n🔧  Lead Gen Agent — First-time Setup\n');

// Read existing .env if it exists
let existing = {};
if (fs.existsSync(ENV_PATH)) {
  fs.readFileSync(ENV_PATH, 'utf8')
    .split('\n')
    .filter(Boolean)
    .forEach(line => {
      const [k, ...v] = line.split('=');
      if (k) existing[k.trim()] = v.join('=').trim();
    });
}

// ── Anthropic API Key ─────────────────────────────────────────
console.log('Get your key at: https://console.anthropic.com/\n');
const currentKey = existing['ANTHROPIC_API_KEY'];
if (currentKey) {
  console.log(`Current key: ${currentKey.slice(0, 15)}... (press Enter to keep it)\n`);
}

const rawKey = await ask('Paste your ANTHROPIC_API_KEY: ');
const anthropicKey = rawKey.trim() || currentKey || '';

if (!anthropicKey) {
  console.log('\n❌  No key provided. Exiting.');
  rl.close();
  process.exit(1);
}

// ── Tavily (optional) ─────────────────────────────────────────
console.log('\n(Optional) Tavily API key for live web search.');
console.log('Get a free key at: https://app.tavily.com/  — press Enter to skip\n');
const currentTavily = existing['TAVILY_API_KEY'];
if (currentTavily) console.log(`Current Tavily key: ${currentTavily.slice(0, 10)}...\n`);

const rawTavily = await ask('Paste your TAVILY_API_KEY (or press Enter to skip): ');
const tavilyKey = rawTavily.trim() || currentTavily || '';

rl.close();

// ── Write .env ────────────────────────────────────────────────
let content = `ANTHROPIC_API_KEY=${anthropicKey}\n`;
if (tavilyKey) content += `TAVILY_API_KEY=${tavilyKey}\n`;

fs.writeFileSync(ENV_PATH, content, 'utf8');

console.log('\n✅  Keys saved to .env');
console.log(`   ANTHROPIC_API_KEY = ${anthropicKey.slice(0, 15)}...`);
if (tavilyKey) console.log(`   TAVILY_API_KEY    = ${tavilyKey.slice(0, 10)}...`);

console.log('\n🚀  You\'re all set! Run the agent with:\n');
console.log('   node index.js\n');

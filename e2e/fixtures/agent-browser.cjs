#!/usr/bin/env node
// Deterministic agent-browser CLI double for E2E diagnostics and shutdown tests.
const { appendFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const home = process.env.WORK_TRACKER_HOME;
const args = process.argv.slice(2);
if (home) appendFileSync(join(home, 'calls.jsonl'), JSON.stringify({ kind: 'agent-browser', args, pid: process.pid }) + '\n');
let scenario = {};
try { scenario = JSON.parse(readFileSync(join(home, 'scenario.json'), 'utf8')); } catch {}
if (scenario.chrome === 'error') process.exit(2);
if (args.includes('--version') || args.includes('-V')) {
  process.stdout.write('agent-browser 0.45.0\n');
} else if (args.includes('tab')) {
  process.stdout.write('[0] https://example.com\n');
} else if (args.includes('close')) {
  process.stdout.write('Browser closed\n');
} else {
  process.stdout.write('ok\n');
}

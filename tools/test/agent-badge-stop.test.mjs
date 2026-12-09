import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const badgePath = path.join(root, 'sovereign-frontend', 'src', 'components', 'AgentBackgroundBadge.tsx');
const source = fs.readFileSync(badgePath, 'utf8');

test('badge polls /api/agent/jobs only through one guarded helper', () => {
  const calls = source.match(/authFetch\(`\$\{process\.env\.NEXT_PUBLIC_API_URL\}\/api\/agent\/jobs`\)/g) || [];
  assert.equal(calls.length, 1, 'the jobs URL must appear exactly once (in the shared helper)');
});

test('badge stops polling after a 403 response', () => {
  assert.match(source, /403/);
  assert.match(source, /forbiddenRef\.current\s*=\s*true/);
  assert.match(source, /if \(forbiddenRef\.current\) return/);
});

test('badge keeps the jobs fetch in the first-check timeout too', () => {
  assert.ok(source.includes('fetchAgentJobs'), 'first-check timeout must reuse the shared helper');
});

test('badge checks the /ai-agent right before any jobs request', () => {
  assert.match(source, /useFeatureStore/);
  assert.match(source, /has\(\s*'\/ai-agent'\s*\)/);
  assert.match(source, /granted === null/);
});

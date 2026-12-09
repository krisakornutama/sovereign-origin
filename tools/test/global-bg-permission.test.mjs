import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');

const sidebar = read('sovereign-frontend/src/components/layout/Sidebar.tsx');
const defcon = read('sovereign-frontend/src/components/dashboard/DefconWidget.tsx');
const wealth = read('sovereign-frontend/src/components/dashboard/WealthWidget.tsx');
const alerts = read('sovereign-frontend/src/components/dashboard/AlertsPanel.tsx');

// --- Sidebar: GET /api/modules must not fire before login / without a feature decision ---
test('sidebar asks /api/modules only after a feature decision exists', () => {
  assert.match(sidebar, /useFeatureStore/, 'sidebar must read the feature store');
  assert.match(sidebar, /granted !== null/, 'sidebar must wait until granted is known (granted !== null)');
  assert.match(sidebar, /\/api\/modules/, 'sidebar still loads enabled modules');
});

test('sidebar modules effect depends on the granted state (not mount-only)', () => {
  // The effect that fetches /api/modules must re-run when `granted` changes,
  // otherwise a logged-out mount fires it before any permission is known.
  // The fetch line itself (not the comment above the effect): anchor on the authFetch call
  const fetchIdx = sidebar.indexOf("authFetch(`${process.env.NEXT_PUBLIC_API_URL}/api/modules`)");
  assert.ok(fetchIdx > 0, 'modules fetch call must exist');
  const after = sidebar.slice(fetchIdx, fetchIdx + 600);
  assert.match(after, /granted/, 'modules effect must re-run when granted changes');
  assert.match(after, /\}\s*,\s*\[[^\]]*granted/, 'modules effect deps must include granted');
});

// --- Dashboard widgets: each checks its own feature before asking ---
test('defcon widget checks /risk-monitor before asking /api/risk-monitor/overview', () => {
  assert.match(defcon, /useFeatureStore/);
  assert.match(defcon, /has\(\s*'\/risk-monitor'\s*\)|hasFeature\(\s*'\/risk-monitor'\s*\)/);
  assert.match(defcon, /granted === null/, 'must wait while permission is still unknown');
  assert.match(defcon, /403/);
  assert.match(defcon, /forbiddenRef\.current\s*=\s*true/, 'must stop after a 403 (same shape as the agent badge)');
});

test('wealth widget checks /treasury before asking /api/portfolio/summary', () => {
  assert.match(wealth, /useFeatureStore/);
  assert.match(wealth, /has\(\s*'\/treasury'\s*\)|hasFeature\(\s*'\/treasury'\s*\)/);
  assert.match(wealth, /granted === null/);
  assert.match(wealth, /403/);
  assert.match(wealth, /forbiddenRef\.current\s*=\s*true/);
});

test('alerts panel checks /automation before POST /api/automation/check', () => {
  assert.match(alerts, /useFeatureStore/);
  assert.match(alerts, /has\(\s*'\/automation'\s*\)|hasFeature\(\s*'\/automation'\s*\)/);
  assert.match(alerts, /granted === null/, 'must wait while permission is still unknown');
  assert.match(alerts, /403/);
  assert.match(alerts, /forbiddenRef\.current\s*=\s*true/, 'must stop after a 403 (same shape as the agent badge)');
});

test('alerts panel still reads /api/dashboard/stats (authenticate only, no featureGuard)', () => {
  assert.match(alerts, /\/api\/dashboard\/stats/);
});

// --- SUPERADMIN bypass: SUPERADMIN never loads features, so granted stays null forever.
// Widgets must ask the API for SUPERADMIN while granted === null (same shape as Sidebar:
// `if (!isSuperadmin && granted === null) return;`). Without the bypass the widgets block
// forever for the admin account even though the backend would accept the call. ---
test('defcon widget lets SUPERADMIN ask while granted is still null', () => {
  assert.match(defcon, /useIsSuperadmin/, 'defcon must read the SUPERADMIN role');
  assert.match(defcon, /!isSuperadmin\s*&&\s*granted\s*===\s*null/, 'defcon must wait only for non-admin users while granted is null');
});

test('wealth widget lets SUPERADMIN ask while granted is still null', () => {
  assert.match(wealth, /useIsSuperadmin/, 'wealth must read the SUPERADMIN role');
  assert.match(wealth, /!isSuperadmin\s*&&\s*granted\s*===\s*null/, 'wealth must wait only for non-admin users while granted is null');
});

test('alerts panel lets SUPERADMIN ask while granted is still null', () => {
  assert.match(alerts, /useIsSuperadmin/, 'alerts must read the SUPERADMIN role');
  assert.match(alerts, /!isSuperadmin\s*&&\s*granted\s*===\s*null/, 'alerts must wait only for non-admin users while granted is null');
});

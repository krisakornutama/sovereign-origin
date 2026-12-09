// Graphics upgrade lock: the shared surfaces in globals.css must carry
// directional light, HUD corner ticks, edge-only neon, a clear focus ring,
// token variables, and shimmer/pulse hooks tied to reduced-motion. The
// dashboard prototype must keep its light hierarchy (glow title, cyan data,
// glow actions) and use pulse-soft for the LIVE dot. Sidebar stays intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../sovereign-frontend/src/styles/globals.css', import.meta.url), 'utf8');
const dashboard = fs.readFileSync(new URL('../../sovereign-frontend/src/pages/dashboard.tsx', import.meta.url), 'utf8');
const sidebar = fs.readFileSync(new URL('../../sovereign-frontend/src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');

function block(selector) {
  const i = css.indexOf(selector);
  assert.ok(i >= 0, `missing selector ${selector}`);
  const open = css.indexOf('{', i);
  const close = css.indexOf('}', open);
  return css.slice(open, close);
}

test('color and shadow tokens live in :root for one shared palette', () => {
  const root = block(':root {');
  assert.match(root, /--neon-green:/);
  assert.match(root, /--neon-cyan:/);
  assert.match(root, /--surface-edge-green:/);
  assert.match(root, /--surface-edge-cyan:/);
  assert.match(root, /--ease-out:/);
});

test('card and panel share one directional light layer', () => {
  const card = block('.card {');
  assert.match(card, /linear-gradient\(180deg/);
  assert.match(card, /linear-gradient\(180deg, rgba\(0, 0, 0/);
  const panel = block('.panel {');
  assert.match(panel, /linear-gradient\(180deg/);
});

test('HUD corner ticks are a reusable class on cards', () => {
  assert.match(css, /\.hud-corners::before/);
  assert.match(css, /\.hud-corners::after/);
  assert.match(css, /border-top:/);
  assert.match(css, /border-bottom:/);
  assert.match(css, /pointer-events: none/);
});

test('neon panels glow only at the edge, not the whole box', () => {
  const glow = block('.panel-glow {');
  assert.match(glow, /box-shadow:/);
  assert.match(glow, /inset 0 0 0 1px/);
  assert.doesNotMatch(glow, /inset 0 0 26px/);
  const cyan = block('.panel-cyan {');
  assert.match(cyan, /inset 0 0 0 1px/);
  assert.doesNotMatch(cyan, /inset 0 0 26px/);
});

test('focus ring and hover lift stay visible and calm', () => {
  assert.match(css, /:focus-visible \{[^}]*outline: 2px solid/);
  assert.match(css, /\.card-hover:hover \{[^}]*transform: translateY\(-1px\)/s);
});

test('shimmer and pulse hooks exist and respect reduced motion', () => {
  assert.match(css, /\.shimmer-bar \{/);
  assert.match(css, /@keyframes shimmer-bar/);
  assert.match(css, /\.live-dot \{/);
  const tail = css.slice(css.lastIndexOf('.shimmer-bar {'));
  assert.match(tail, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.live-dot \{ animation: none; \}/);
});

test('dashboard keeps the approved light hierarchy', () => {
  assert.match(dashboard, /className="glow-text">Dashboard</);
  assert.match(dashboard, /card panel-cyan/);
  assert.match(dashboard, /card panel-glow/);
  assert.match(dashboard, /hud-corners/);
  assert.match(dashboard, /live-dot/);
  assert.match(dashboard, /motion-safe:/);
});

test('sidebar keeps its glow identity and pulse dot', () => {
  assert.match(sidebar, /glow-text/);
  assert.match(sidebar, /pulse-soft/);
  assert.match(sidebar, /hud-corners/);
});

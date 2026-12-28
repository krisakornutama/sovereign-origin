// src/services/firewall-engine.service.ts
//
// Firewall Engine — กฎ allow/deny (ทิศทาง/โปรโตคอล/IP/พอร์ต) + จำแนกการเชื่อมต่อ
// "unknown" = การเชื่อมต่อที่ไม่ตรงกับกฎใดเลย → ตัดสินด้วยนโยบายเริ่มต้น
// และสร้างสคริปต์ netsh advfirewall เพื่อบังคับใช้กับ Windows Firewall จริง
import net from 'node:net';

export type RuleAction = 'ALLOW' | 'DENY';
export type RuleDirection = 'IN' | 'OUT' | 'BOTH';

export interface FirewallRule {
  id: string;
  name: string;
  action: RuleAction | string; // ALLOW | DENY (DB คืน string)
  direction: RuleDirection | string; // IN | OUT | BOTH
  protocol: string; // ANY | TCP | UDP | ICMP
  remote_ip: string | null; // IP หรือ CIDR
  remote_port: string | null; // พอร์ตหรือช่วง เช่น 443, 8000-8100
  local_port: string | null;
  priority: number; // เลขสูง = สำคัญก่อน
  description?: string | null;
  enabled?: boolean;
}

export interface NetConnection {
  protocol: string; // TCP | UDP
  local: string; // ip:port
  remote: string; // ip:port | *:*
  state: string;
  pid: string;
}

export interface ClassifyResult {
  action: RuleAction;
  rule: FirewallRule | null;
  label: 'ALLOWED' | 'BLOCKED' | 'UNKNOWN';
  message: string;
}

// ── IP / CIDR ──

function ipToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = (out << 8) | n;
  }
  return out >>> 0;
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const c = String(cidr ?? '').trim();
  if (!c) return false;
  if (!c.includes('/')) return ip === c;
  const [net, prefixStr] = c.split('/');
  const prefix = Number(prefixStr);
  const ipInt = ipToInt(ip);
  const netInt = ipToInt(net);
  if (ipInt == null || netInt == null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

// ── port match ──

function portMatches(portStr: string | null, port: number | null): boolean {
  if (!portStr) return true; // กฎไม่จำกัดพอร์ต
  const s = String(portStr).trim();
  if (s.includes('-')) {
    const [a, b] = s.split('-').map((x) => Number(x.trim()));
    if (port != null && Number.isFinite(a) && Number.isFinite(b)) return port >= a && port <= b;
    return false;
  }
  const single = Number(s);
  return port != null && Number.isFinite(single) && port === single;
}

function parsePort(addr: string | null | undefined): number | null {
  if (!addr) return null;
  const idx = addr.lastIndexOf(':');
  if (idx < 0) return null;
  const p = Number(addr.slice(idx + 1));
  return Number.isFinite(p) ? p : null;
}

// ── netstat parse ──

export function parseNetstat(raw: string): NetConnection[] {
  const out: NetConnection[] = [];
  for (const line of String(raw ?? '').split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const m = t.match(/^(TCP|UDP|tcp|udp)\s+([^\s]+)\s+([^\s]+)\s+(?:([^\s]+)\s+)?(\d+)?/);
    if (!m) continue;
    out.push({
      protocol: m[1].toUpperCase(),
      local: m[2],
      remote: m[3],
      state: m[4] || '—',
      pid: m[5] || 'N/A',
    });
  }
  return out;
}

// ── classify ──

function ruleMatches(rule: FirewallRule, conn: NetConnection): boolean {
  const proto = conn.protocol.toUpperCase();
  if (rule.protocol !== 'ANY' && rule.protocol.toUpperCase() !== proto) return false;
  const remoteIp = conn.remote.split(':')[0];
  if (rule.remote_ip && !ipInCidr(remoteIp, rule.remote_ip)) return false;
  const remotePort = parsePort(conn.remote);
  if (!portMatches(rule.remote_port, remotePort)) return false;
  const localPort = parsePort(conn.local);
  if (!portMatches(rule.local_port, localPort)) return false;
  return true;
}

export function classifyConnection(
  conn: NetConnection,
  rules: FirewallRule[],
  defaultPolicy: RuleAction
): ClassifyResult {
  const enabled = rules.filter((r) => r.enabled !== false);    const sorted = [...enabled].sort((a, b) => b.priority - a.priority);
  for (const rule of sorted) {
    if (ruleMatches(rule, conn)) {
      const action = rule.action === 'DENY' ? 'DENY' : 'ALLOW';
      return {
        action,
        rule,
        label: action === 'ALLOW' ? 'ALLOWED' : 'BLOCKED',
        message: `${action === 'ALLOW' ? 'อนุญาต' : 'บล็อก'}โดยกฎ "${rule.name}" (${rule.protocol} ${rule.direction})`,
      };
    }
  }
  return {
    action: defaultPolicy,
    rule: null,
    label: 'UNKNOWN',
    message: `ไม่ตรงกับกฎใด — นโยบายเริ่มต้น ${defaultPolicy === 'ALLOW' ? 'อนุญาต' : 'บล็อก'}`,
  };
}

/** evaluateConnection — เหมือน classify แต่ label UNKNOWN ชัดเจนสำหรับหน้า UI */
export function evaluateConnection(
  conn: NetConnection,
  rules: FirewallRule[],
  defaultPolicy: RuleAction
): ClassifyResult & { label: 'ALLOWED' | 'BLOCKED' | 'UNKNOWN' } {
  const r = classifyConnection(conn, rules, defaultPolicy);
  if (r.rule == null) {
    return {
      ...r,
      label: 'UNKNOWN',
      message: '⚠️ การเชื่อมต่อที่ไม่รู้จัก (unknown) — ไม่ตรงกับกฎ allowlist ใด',
    };
  }
  return r as ClassifyResult & { label: 'ALLOWED' | 'BLOCKED' | 'UNKNOWN' };
}

// ── host script (Windows Firewall ผ่าน netsh) ──

/** ข้อความประกอบกฎต้องไม่มี CR/LF/control char — กันหลุดบรรทัดในสคริปต์ .bat */
export function hasControlChars(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(String(value ?? ''));
}

/**
 * IP/CIDR/range/comma list ที่ netsh รับได้ — คืน false ทันทีถ้ามีอักขระแปลก
 * (ช่องว่าง เครื่องหมาย & | ; " หรือขึ้นบรรทัดใหม่) เพื่อไม่ให้หลุดเป็นคำสั่ง batch
 */
export function isValidFirewallRemoteIp(value: string): boolean {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 60) return false;
  if (!/^[0-9a-fA-F:.,/-]+$/.test(raw)) return false;
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.some((p) => !p)) return false;
  return parts.every((part) => {
    if (part.includes('-')) {
      const [a, b, ...rest] = part.split('-');
      if (rest.length || !a || !b) return false;
      const va = net.isIP(a);
      return va !== 0 && va === net.isIP(b);
    }
    if (part.includes('/')) {
      const [addr, prefix, ...rest] = part.split('/');
      if (rest.length || !addr || !/^\d{1,3}$/.test(prefix)) return false;
      const ver = net.isIP(addr);
      if (ver === 0) return false;
      const n = Number(prefix);
      return n >= 0 && n <= (ver === 4 ? 32 : 128);
    }
    return net.isIP(part) !== 0;
  });
}

/** พอร์ต/ช่วง/รายการคั่น comma ที่ netsh รับได้ (1-65535) — ไม่มีอักขระที่ทำให้หลุดคำสั่ง */
export function isValidFirewallPort(value: string): boolean {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 40) return false;
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.some((p) => !p)) return false;
  return parts.every((part) => {
    const m = part.match(/^(\d{1,5})(?:-(\d{1,5}))?$/);
    if (!m) return false;
    const a = Number(m[1]);
    const b = m[2] !== undefined ? Number(m[2]) : a;
    return a >= 1 && a <= 65535 && b >= a && b <= 65535;
  });
}

/** ข้อความในบรรทัด REM: บรรทัดเดียว ไม่มีอักขระที่ cmd ตีความเป็นตัวดำเนินการ */
function sanitizeScriptComment(value: string): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[&|<>^%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function buildHostScript(rules: FirewallRule[], defaultPolicy: RuleAction): string {
  const lines: string[] = [];
  lines.push('@echo off');
  lines.push('REM ─────────────────────────────────────────────');
  lines.push('REM SOVEREIGN OS Firewall — สคริปต์บังคับใช้กับ Windows Firewall');
  lines.push('REM รันด้วยสิทธิ์ Administrator (คลิกขวา → Run as administrator)');
  lines.push('REM ─────────────────────────────────────────────');
  // ห้ามแตะนโยบายเริ่มต้นของทุกโพรไฟล์: `blockoutbound` = เครื่องขาดเน็ตทั้งตัว
  // (เหตุจริง 2026-11-15 — ดู tools/security/host-network-guard.mjs) จึงเพิ่มได้
  // เฉพาะกฎรายพอร์ต/ราย IP ด้านล่างเท่านั้น
  lines.push(`REM ไม่แตะนโยบายเริ่มต้นของทั้งเครื่อง (default policy ใช้จำแนกเท่านั้น: ${defaultPolicy})`);
  lines.push('');
  lines.push('REM ── กฎจากระบบ ──');
  const used = new Set<string>();
  for (const rule of rules) {
    if (rule.enabled === false) continue;
    const protoRaw = String(rule.protocol ?? '').toLowerCase();
    if (!['any', 'tcp', 'udp', 'icmp'].includes(protoRaw)) continue;
    // ค่าที่ไม่ผ่านรูปที่ netsh รับ = ข้ามกฎนั้นทั้งกฎ (ไม่ตัด field ออกเพราะจะเปลี่ยนความหมายกฎ)
    if (rule.remote_ip && !isValidFirewallRemoteIp(rule.remote_ip)) continue;
    if (rule.remote_port && !isValidFirewallPort(rule.remote_port)) continue;
    if (rule.local_port && !isValidFirewallPort(rule.local_port)) continue;
    const name = `SOV_${rule.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}`;
    if (used.has(name)) continue;
    used.add(name);
    const direction = rule.direction === 'IN' ? 'in' : rule.direction === 'OUT' ? 'out' : 'in';
    const action = rule.action === 'ALLOW' ? 'allow' : 'block';
    const proto = protoRaw === 'any' ? 'any' : protoRaw;
    let cmd = `netsh advfirewall firewall add rule name="${name}" dir=${direction} action=${action} protocol=${proto}`;
    if (rule.remote_ip) cmd += ` remoteip=${rule.remote_ip}`;
    if (rule.remote_port) cmd += ` remoteport=${rule.remote_port}`;
    if (rule.local_port) cmd += ` localport=${rule.local_port}`;
    cmd += ` profile=any`;
    const safeName = sanitizeScriptComment(rule.name);
    const safeDesc = rule.description ? sanitizeScriptComment(rule.description) : '';
    lines.push(`REM ${safeName}${safeDesc ? ' — ' + safeDesc : ''}`);
    lines.push(cmd);
    lines.push('');
  }
  lines.push('echo.');
  lines.push('echo ✅ นำกฎทั้งหมดไปใช้กับ Windows Firewall แล้ว');
  lines.push('pause');
  return lines.join('\r\n');
}

// ── รายงานสถานะ (แทนค่าฮาร์ดโค้ด unknown) ──

export function engineStatus(
  rules: FirewallRule[],
  defaultPolicy: RuleAction
): { engine: 'active' | 'inactive'; rules: number; enabledRules: number; defaultPolicy: RuleAction; note: string } {
  const enabled = rules.filter((r) => r.enabled !== false);
  return {
    engine: rules.length > 0 || defaultPolicy === 'DENY' ? 'active' : 'inactive',
    rules: rules.length,
    enabledRules: enabled.length,
    defaultPolicy,
    note:
      rules.length > 0
        ? `กฎ ${enabled.length}/${rules.length} รายการทำงาน — การเชื่อมต่อ unknown ถูก${defaultPolicy === 'DENY' ? 'บล็อก' : 'อนุญาต'}ตามนโยบายเริ่มต้น`
        : 'ยังไม่มีกฎ — ทุกอย่างเป็น unknown ผ่านนโยบายเริ่มต้น',
  };
}

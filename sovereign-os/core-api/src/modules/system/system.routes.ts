import { Router } from 'express';
import { asyncRoute } from '../../lib/async-handler';
import os from 'os';
import { authenticate, requireRole } from '../../middleware/auth.middleware';
import { agentActions } from '../../services/agent-actions.service';
import { listProcesses } from '../../services/system-processes.service';
import { getDiskInfo } from '../../services/system-monitor.service';
import { getClientHealthSummary } from '../../services/client-monitor.service';
import { getWanState, checkWanNow, rebootRouter, checkRouterNow, scanLanDevices, runSpeedtest } from '../../services/wan-monitor.service';
import { fetchRouterSimData, setAdminPassword } from '../../services/tplink-mr505.service';
import { probeSystemServices } from '../../services/system-services.service';
import { SUPERADMIN_ONLY } from '../../lib/roles';

// ────────────────────────────────────────────────────────────────────────────
// System — ย้ายมาจาก inline routes ใน server.ts
// livenessRouter: GET /healthz (ไม่มี auth — Docker healthcheck + watchdog)
// systemApiRouter (mount ที่ /api/system):
//   GET  /health           สุขภาพเครื่อง (uptime/cpu/mem/disk)
//   GET  /processes        รายการ process ที่รันอยู่
//   POST /processes/kill   kill ผ่าน guard + autonomy เดียวกับ AI agent
// ────────────────────────────────────────────────────────────────────────────

export const livenessRouter = Router();

livenessRouter.get('/healthz', (_req, res) => {
  res.json({ ok: true, uptime: Math.floor(process.uptime()) });
});

const router = Router();

// System Health (SUPERADMIN เท่านั้น — NEXT1-013: ผู้เรียกหน้าเว็บจริงมีเฉพาะหน้า /system)
router.get('/health', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  const uptime = os.uptime();
  const cpuUsage = (os.loadavg()[0] / os.cpus().length * 100).toFixed(1) + '%';
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memory = ((totalMem - freeMem) / totalMem * 100).toFixed(1) + '%';
  let disk = 'N/A';
  try {
    const info = await getDiskInfo();
    if (info) disk = `${info.usedPct}% เต็ม · เหลือ ${(info.freeMb / 1024).toFixed(1)} GB / ${(info.totalMb / 1024).toFixed(1)} GB`;
  } catch {
    // ไม่ได้ข้อมูลดิสก์ = แสดง N/A
  }
  res.json({
    uptime: Math.floor(uptime / 3600) + 'h ' + Math.floor((uptime % 3600) / 60) + 'm',
    cpuUsage,
    memory,
    disk
  });
});

// GET /api/system/services — สถานะบริการจริง (DB / MQTT / Ollama)
// หน้า /system ใช้แทนรายการ hardcode เดิมที่โชว์ "● Running" ตลอดเวลา
// SUPERADMIN เท่านั้น (NEXT1-012): หน้า /system เป็นหน้าเฉพาะ SUPERADMIN อยู่แล้วทั้งสามชั้น
router.get('/services', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    res.json(await probeSystemServices());
  } catch {
    res.status(500).json({ error: 'Failed to probe services' });
  }
});

// GET /api/system/processes - รายการ process ที่รันอยู่ (สำหรับปุ่ม killProcess)
// SUPERADMIN เท่านั้น (NEXT1-012): ข้อมูลเครื่องโฮสต์ระดับเดียวกับ kill ที่ล็อกไว้แล้ว
router.get('/processes', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    res.json(await listProcesses());
  } catch (err) {
    console.error('List processes error:', err);
    res.status(500).json({ error: 'Failed to list processes' });
  }
});

// POST /api/system/processes/kill - kill ผ่าน guard + autonomy เดียวกับ AI agent
// 200 = สำเร็จ, 202 = รออนุมัติ (โหมด suggest), 403 = ถูกปฏิเสธ (view / guard)
// SUPERADMIN เท่านั้น: การฆ่า process ของ host เป็นการกระทำระดับเครื่อง ไม่ใช่ระดับผู้ใช้ทั่วไป
router.post('/processes/kill', authenticate, requireRole(...SUPERADMIN_ONLY), asyncRoute(async (req, res) => {
  const { pid, name } = req.body || {};
  const args: any = {};
  if (pid !== undefined && pid !== null && pid !== '') {
    args.pid = Number(pid);
  } else if (typeof name === 'string' && name.trim()) {
    args.name = name.trim();
  } else {
    return res.status(400).json({ error: 'pid or name is required' });
  }

  const result = await agentActions.executeAction('killProcess', args, {
    actor: req.user?.id,
    source: 'system-ui',
    ip: req.ip,
  });
  if (result.status === 'denied') return res.status(403).json(result);
  if (result.status === 'requires_approval') return res.status(202).json(result);
  return res.json(result);
}));

// ── Client Health — สรุป error ที่เก็บจาก browser ผู้ใช้ (SecurityEvent event_type=CLIENT_ERROR) ──
// GET /api/system/client-health?days=7 — แผง Client Health ในหน้า /system (SUPERADMIN เท่านั้น — NEXT1-013)
router.get('/client-health', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(String(req.query.days) || '7', 10) || 7, 1), 30);
    res.json(await getClientHealthSummary(days));
  } catch (err) {
    console.error('client-health summary failed:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Failed to summarize client health' });
  }
});

// ── WAN Monitor (Archer MR505 SIM) ──
// GET /api/system/wan — สถานะเน็ตผ่านซิม ณ ปัจจุบัน (SUPERADMIN เท่านั้น — NEXT1-012)
router.get('/wan', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  res.json(getWanState());
});

// POST /api/system/wan/check — ตรวจครบทั้ง router + WAN (สด) (SUPERADMIN เท่านั้น — NEXT1-012)
router.post('/wan/check', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    await checkRouterNow();
    const wan = await checkWanNow();
    const { classifyWanIssue } = await import('../../services/wan-monitor.service');
    const s = getWanState();
    res.json({ ...wan, router: s.router, issue: classifyWanIssue(s.router.up, wan.up) });
  } catch (err) {
    res.status(500).json({ error: 'WAN check failed' });
  }
});

// GET /api/system/wan/devices — อุปกรณ์ที่ต่อ router ตอนนี้ + สแกนใหม่ทันที (SUPERADMIN เท่านั้น — NEXT1-012)
router.get('/wan/devices', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    const devices = await scanLanDevices();
    res.json({ devices, count: devices.length, subnet: getWanState().subnet });
  } catch (err) {
    res.status(500).json({ error: 'LAN scan failed' });
  }
});

// POST /api/system/wan/speedtest — วัดความเร็วซิมจริง (โหลด ~2MB จาก Cloudflare) (SUPERADMIN เท่านั้น — NEXT1-012)
router.post('/wan/speedtest', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    res.json(await runSpeedtest());
  } catch (err) {
    res.status(500).json({ error: 'Speedtest failed' });
  }
});

// GET /api/system/wan/sim — ข้อมูลซิมจากใน router (SUPERADMIN เท่านั้น — NEXT1-012) (สัญญาณ RSRP/SINR · data usage · clients ครบ)
// เราเตอร์ไม่ตอบ = สถานะฮาร์ดแวร์ ไม่ใช่บั๊กเซิร์ฟเวอร์ — คืน 200 + loggedIn:false เสมอ
// (เคสจริง 26/9: router กระตุก → throw → 500 → ui-sweep/nightly gate ติดยาทั้งเกต ทั้งที่ระบบปกติ
//  และตอน login ไม่ผ่าน service เองก็คืน 200 degraded อยู่แล้ว — เคส throw จึงไม่สม่ำเสมอ)
router.get('/wan/sim', authenticate, requireRole(...SUPERADMIN_ONLY), async (_req, res) => {
  try {
    res.json(await fetchRouterSimData());
  } catch (err) {
    console.error('WAN SIM fetch error (คืน 200 degraded):', err instanceof Error ? err.message : err);
    res.json({ loggedIn: false, error: 'router unreachable — เช็คสาย LAN/สัญญาณ LTE' });
  }
});

// PUT /api/system/wan/admin-password {password} — ตั้งรหัส admin ของ router (SUPERADMIN)
router.put('/wan/admin-password', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    const pw = String(req.body?.password || '');
    if (!pw) return res.status(400).json({ error: 'password required' });
    await setAdminPassword(pw);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to set password' });
  }
});

// POST /api/system/wan/reboot — รีบูต router (SUPERADMIN, ต้องตั้ง ROUTER_REBOOT_CMD ก่อน)
router.post('/wan/reboot', authenticate, requireRole(...SUPERADMIN_ONLY), asyncRoute(async (_req, res) => {
  const result = await rebootRouter();
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json({ success: true });
}));

export default router;

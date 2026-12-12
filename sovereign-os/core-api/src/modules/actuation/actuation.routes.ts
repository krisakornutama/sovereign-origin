// ── Actuation Engine Routes — Closed-Loop Actuation Sandbox ──
// GET    /api/actuation/status       — โหมด + envelope + actuators + ประวัติ
// GET    /api/actuation/rules        — กฎเหล็ก (hard limits) ที่ทำงานอยู่
// POST   /api/actuation/execute      — มนุษย์สั่ง actuator (ผ่าน Safety Envelope ด้วย)
// POST   /api/actuation/sync-levers  — ทดสอบ mapper: levers → actuator commands
// PUT    /api/actuation/mode         — sandbox ↔ real (real ถูกล็อกด้วย ACT_ALLOW_REAL)
// PUT    /api/actuation/occupancy    — บังคับสถานะ "มีคนอยู่บ้าน" (ทดสอบกฎ OCCUPANCY)
// POST   /api/actuation/simulate-failure — จำลอง relay ค้าง (ทดสอบ ACTUATION_FAILED + rollback)
import { Router } from 'express';
import { asyncRoute } from '../../lib/async-handler';
import { authenticate, requireRole } from '../../middleware/auth.middleware';
import { actuationService } from '../../services/actuation.service';
import { parseOccupancyInput } from '../../services/actuation-occupancy';
import { READ_ROLES, SUPERADMIN_ONLY, WRITE_ROLES } from '../../lib/roles';

const router = Router();

router.get('/status', authenticate, requireRole(...READ_ROLES), (_req, res) => {
  res.json(actuationService.status());
});

router.get('/rules', authenticate, requireRole(...READ_ROLES), (_req, res) => {
  res.json(actuationService.envelopeRules());
});

// มนุษย์สั่ง actuator — SYSTEM_AI สั่งผ่าน HTTP ไม่ได้ (Strict AI/Actuator Separation)
// SEC-048: SITE_ADMIN ถูกถอดออก — docs/modules/fleet.md ประกาศว่า SITE_ADMIN อ่านอย่างเดียว
// และเส้นนี้ไม่ตรวจขอบเขตสาขา ⇒ SITE_ADMIN สั่ง actuator ข้ามสาขาได้ (ชุดเดียวกับ relay/devices)
router.post('/execute', authenticate, requireRole(...WRITE_ROLES), asyncRoute(async (req, res) => {
  const { actuatorId, state, reason } = req.body || {};
  if (!actuatorId || !state) return res.status(400).json({ error: 'ต้องระบุ actuatorId + state' });
  const r = await actuationService.executeCommand({
    actuatorId: String(actuatorId),
    desiredState: String(state),
    actor: 'human',
    reason: String(reason || 'มนุษย์สั่งผ่าน UI'),
  });
  res.status(r.ok ? 200 : 403).json(r);
}));

router.post('/sync-levers', authenticate, requireRole(...SUPERADMIN_ONLY), asyncRoute(async (req, res) => {
  const levers = req.body?.levers;
  if (!levers || typeof levers !== 'object') return res.status(400).json({ error: 'ต้องส่ง levers object' });
  const actor = req.body?.actor === 'governor' ? 'governor' : 'human';
  const results = await actuationService.syncActuatorsFromLevers(levers, actor);
  res.json({ actor, results });
}));

router.put('/mode', authenticate, requireRole(...SUPERADMIN_ONLY), (req, res) => {
  const r = actuationService.setMode(String(req.body?.mode || 'sandbox') as any);
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json(actuationService.status());
});

router.put('/occupancy', authenticate, requireRole(...SUPERADMIN_ONLY), (req, res) => {
  // แปลเฉพาะค่าที่ชัดเจน: true/false/1/0/'true'/'false'/'unknown'/null — ค่าอื่น = 400
  const parsed = parseOccupancyInput(req.body?.occupied);
  if (!parsed.ok) {
    return res.status(400).json({ error: 'occupied ต้องเป็น true, false, null หรือ "unknown" เท่านั้น' });
  }
  res.json(actuationService.setOccupancy(parsed.value));
});

router.post('/simulate-failure', authenticate, requireRole(...SUPERADMIN_ONLY), (req, res) => {
  const actuatorId = String(req.body?.actuatorId || '');
  if (!actuatorId) return res.status(400).json({ error: 'ต้องระบุ actuatorId' });
  res.json(actuationService.toggleSimFailure(actuatorId));
});

export default router;
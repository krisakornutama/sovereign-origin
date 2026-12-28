import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth.middleware';
import { config } from '../../config';
import { SITE_WRITE_ROLES } from '../../lib/roles';

/**
 * บทบาทที่ลบข้อมูลเทเลเมตรีได้ — ลบแล้วกู้ไม่ได้ (ไม่มี retention ที่กู้คืนได้)
 * KID/SYSTEM_AI ต้องไม่ถึงมือ: ข้อมูลจริงใน hypertable คือหลักฐานย้อนหลังของทั้งระบบ
 */

/** เพดานจำนวนแถวต่อคำขอ — `sensor_telemetry` โตไม่จำกัด, `limit` จาก query คือทางดึงทั้งตาราง */
const MAX_LIST_ROWS = 5000;

// ────────────────────────────────────────────────────────────────────────────
// Sensor data CRUD ด้วยมือ (UI) — ย้ายมาจาก inline routes ใน server.ts
// POST   /api/sensors/data         เพิ่มค่าเซนเซอร์ด้วยมือ
// GET    /api/sensors/metrics      รายชื่อ metric ทั้งหมด
// GET    /api/sensors/all          ข้อมูลย้อนหลัง
// DELETE /api/sensors/:metric      ลบ record ของ metric (manual-input)
// DELETE /api/sensors/:metric/all  ลบทุก record ของ metric
// หมายเหตุ: mount หลัง sensor.routes.ts เสมอ (ต้องให้ /devices จับก่อน /:metric)
// ────────────────────────────────────────────────────────────────────────────
const router = Router();

// Manual sensor data insertion (for UI) — เขียน time-series จริง ต้องมีสิทธิ์ระดับเขียน سایت
// (KID/SYSTEM_AI ต้องไม่ถึงมือ — เหมือน DELETE ในไฟล์นี้)
router.post('/data', authenticate, requireRole(...SITE_WRITE_ROLES), async (req, res) => {
  try {
    const { node_id, device_id, metric, value } = req.body;
    // ตรวจค่าก่อนแตะ TimescaleDB — metric เป็นชื่อ และ value ต้องเป็นตัวเลขจริง
    if (!metric || typeof metric !== 'string' || metric.length > 60) {
      return res.status(400).json({ error: 'metric ต้องเป็น string ยาว 1-60 ตัวอักษร' });
    }
    // แก้ 3/10/69: Number(null) = 0 · Number('') = 0 · Number(false) = 0 · Number([]) = 0
    // ผ่าน Number.isFinite ทั้งหมด → ค่าที่ "ไม่ได้ส่งมา" ถูกเขียนลง time-series เป็น 0
    // (อุณหภูมิ 0°C ปลอม ๆ ปนในข้อมูลจริง) — รับเฉพาะ "ตัวเลข" หรือ "สตริงที่แปลงเป็นตัวเลขได้"
    // เท่านั้น ที่เหลือปฏิเสธ ไม่ใช่พึ่ง isFinite อย่างเดียว
    const isNumber = typeof value === 'number' && Number.isFinite(value);
    const isNumericString =
      typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
    if (!isNumber && !isNumericString) {
      return res.status(400).json({ error: 'value ต้องเป็นตัวเลข' });
    }
    const numericValue = Number(value);
    const nodeId = node_id || req.user?.assigned_node_id || config.defaults.telemetryNodeId;
    const deviceId = device_id || 'manual-input';
    await prisma.$queryRawUnsafe(
      `INSERT INTO sensor_telemetry (time, node_id, device_id, metric, value)
       VALUES (NOW(), $1::uuid, $2, $3, $4)`,
      nodeId, deviceId, metric, numericValue
    );
    res.status(201).json({ success: true, message: `เพิ่ม ${metric} = ${numericValue} สำเร็จ` });
  } catch (err) {
    console.error('Add sensor error:', err);
    res.status(500).json({ error: 'เพิ่มข้อมูลไม่สำเร็จ' });
  }
});

// Sensor metrics list
// อ่าน DB ไม่ได้ ≠ ไม่มี metric — ต้อง 500 พร้อมเหตุผล ไม่ใช่ 200 [] (ผู้เรียกอ่านว่า "ไม่มีข้อมูล")
router.get('/metrics', authenticate, async (_req, res) => {
  try {
    const result = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT DISTINCT metric FROM sensor_telemetry ORDER BY metric`
    );
    res.json({ metrics: result.map((r: any) => r.metric), degraded: false });
  } catch (err) {
    res.status(500).json({
      error: 'อ่านรายชื่อ metric จากฐานข้อมูลไม่ได้',
      metrics: [],
      degraded: true,
      detail: String((err as Error)?.message || '').slice(0, 200),
    });
  }
});

// Sensor data list
router.get('/all', authenticate, async (req, res) => {
  try {
    const { metric, limit } = req.query;
    // limit ต้องเป็นจำนวนเต็ม 1..MAX_LIST_ROWS — ห้าม clamp เงียบ ๆ (ผู้เรียกต้องรู้ว่าไม่ได้ของครบ)
    const requested = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(requested) || requested < 1 || requested > MAX_LIST_ROWS) {
      return res.status(400).json({ error: `limit ต้องเป็นจำนวนเต็ม 1-${MAX_LIST_ROWS}` });
    }
    let query = `SELECT time, node_id, device_id, metric, value FROM sensor_telemetry WHERE 1=1`;
    const params: any[] = [];
    if (metric && metric !== 'all') {
      query += ` AND metric = $${params.length + 1}`;
      params.push(metric);
    }
    query += ` ORDER BY time DESC LIMIT $${params.length + 1}`;
    params.push(requested);
    const result = await prisma.$queryRawUnsafe<Array<any>>(query, ...params);
    res.json(result);
  } catch (err) {
    // เคยตอบ `500 []` ⇒ อ่านว่า "ไม่มีข้อมูล" ทั้งที่จริงคือ "อ่านไม่ได้"
    res.status(500).json({
      error: 'อ่านข้อมูลเซ็นเซอร์ไม่สำเร็จ',
      records: [],
      detail: String((err as Error)?.message || '').slice(0, 200),
    });
  }
});

// Delete sensor record
router.delete('/:metric', authenticate, requireRole(...SITE_WRITE_ROLES), async (req, res) => {
  try {
    const { metric } = req.params;
    const { device_id } = req.query;
    await prisma.$queryRawUnsafe(
      `DELETE FROM sensor_telemetry WHERE metric = $1 AND device_id = $2`,
      metric,
      device_id || 'manual-input'
    );
    res.json({ success: true, message: `ลบ ${metric} สำเร็จ` });
  } catch (err) {
    res.status(500).json({ error: 'ลบไม่สำเร็จ' });
  }
});

// Delete all records of a metric
router.delete('/:metric/all', authenticate, requireRole(...SITE_WRITE_ROLES), async (req, res) => {
  try {
    await prisma.$queryRawUnsafe(`DELETE FROM sensor_telemetry WHERE metric = $1`, req.params.metric);
    res.json({ success: true, message: `ลบ ${req.params.metric} ทั้งหมดสำเร็จ` });
  } catch (err) {
    res.status(500).json({ error: 'ลบไม่สำเร็จ' });
  }
});

export default router;

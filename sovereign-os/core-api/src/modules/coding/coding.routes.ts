// src/modules/coding/coding.routes.ts
// Coding Agent — พิมพ์ภาพรวมครั้งเดียว → AI วางแผน เขียนโค้ด ตรวจงาน เสนอทางต่อ (ทำงานเบื้องหลัง)
import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.middleware';
import {
  createCodingJob,
  listCodingJobs,
  deleteCodingJob,
  processCodingQueue,
  suggestNext,
  applyFilesToProject,
} from '../../services/coding-agent.service';
import { SUPERADMIN_ONLY, READ_ROLES } from '../../lib/roles';

const router = Router();

// POST /api/coding/jobs { task, model?, reasoningEffort?, autonomy?, imageBase64? } — สั่งงานเขียนโค้ด
router.post('/jobs', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    const { id } = await createCodingJob(String(req.body?.task ?? ''), {
      model: String(req.body?.model || ''),
      reasoningEffort: String(req.body?.reasoningEffort || ''),
      autonomy: String(req.body?.autonomy || ''),
      imageBase64: String(req.body?.imageBase64 || ''),
    });
    // kick runner แบบไม่บล็อก (route ไม่รอผล)
    void processCodingQueue().catch((err) => console.error('coding queue kick error:', err));
    res.status(202).json({ success: true, id });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || 'สั่งงานเขียนโค้ดไม่สำเร็จ') });
  }
});

// GET /api/coding/jobs — รายการงานทั้งหมด (poll ได้)
router.get('/jobs', authenticate, requireRole(...READ_ROLES), async (_req, res) => {
  try {
    const jobs = await listCodingJobs();
    res.json({ jobs });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || 'ดึงรายการงานไม่สำเร็จ') });
  }
});

// DELETE /api/coding/jobs/:id
router.delete('/jobs/:id', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    await deleteCodingJob(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || 'ลบงานไม่สำเร็จ') });
  }
});

// POST /api/coding/jobs/:id/apply — เขียนไฟล์จากงานที่เสร็จ ลงโปรเจ็กจริง (path ในแผน)
router.post('/jobs/:id/apply', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    const result = await applyFilesToProject(req.params.id);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || 'เขียนไฟล์ลงโปรเจ็กไม่สำเร็จ') });
  }
});

// POST /api/coding/suggest { task, summary } — เสนอทางต่อ 2-4 ตัวเลือก
router.post('/suggest', authenticate, requireRole(...SUPERADMIN_ONLY), async (req, res) => {
  try {
    const opts = await suggestNext(String(req.body?.task ?? ''), String(req.body?.summary ?? ''));
    res.json({ suggestions: opts });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || 'สร้างข้อเสนอไม่สำเร็จ') });
  }
});

export default router;

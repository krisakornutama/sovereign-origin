// shaderMotion.ts — สูตรเดียวที่ตัดสินว่า "ฉาก WebGL ควรเคลื่อนไหวหรือไม่"
// ใช้ร่วมกันโดย ShaderGradientBackdrop (ตัวจริง) และแผง "ทำไมแสงไม่ขยับ" ใน Settings
// ห้ามเขียนสูตรซ้ำที่อื่น: ถ้าจะเพิ่มเงื่อนไขใหม่ ให้เพิ่มที่นี่ที่เดียวแล้วทั้งสองฝั่งได้พร้อมกัน
//
// กติกาที่สืบทอดมา: GRAPHICS-V7 (ระดับต่ำหยุด), V8 (หน้าต่างซ่อนหยุด),
// V11 (นอกจอหยุด), V15 (ถอดปลั๊ก/ประหยัดแบตหยุด) — ไม่เปลี่ยนลำดับความสำคัญ

export type ShaderMotionQuality = 'high' | 'medium' | 'low';

export type ShaderMotionInputs = {
  /** ผู้ใช้/OS ตั้ง prefers-reduced-motion: reduce */
  reduced: boolean;
  /** หน้าต่าง/แท็บถูกซ่อน (V8) */
  pageHidden: boolean;
  /** ชิ้นนั้นตัดกับจอที่เห็นอยู่หรือไม่ (V11) */
  onScreen: boolean;
  /** ถอดปลั๊ก/ประหยัดแบต (V15) */
  batterySaver: boolean;
  /** ระดับกราฟิกที่ผู้ใช้เลือก (V6) */
  quality: ShaderMotionQuality;
};

export type ShaderMotionReason =
  | 'reduced-motion'
  | 'power-saver'
  | 'offscreen'
  | 'low-quality'
  | 'page-hidden';

/** ลำดับเหตุผลคงที่ (ใช้ทั้งรายงานในแผงและเทสต์) */
export const MOTION_REASON_ORDER: ShaderMotionReason[] = [
  'reduced-motion',
  'power-saver',
  'offscreen',
  'low-quality',
  'page-hidden',
];

/** เหตุผลทั้งหมดที่ทำให้ฉากหยุด — ว่าง = ไม่มีอะไรหยุด */
export function shaderMotionReasons(inputs: ShaderMotionInputs): ShaderMotionReason[] {
  const reasons: ShaderMotionReason[] = [];
  if (inputs.reduced) reasons.push('reduced-motion');
  if (inputs.batterySaver) reasons.push('power-saver');
  if (inputs.onScreen === false) reasons.push('offscreen');
  if (inputs.quality === 'low') reasons.push('low-quality');
  if (inputs.pageHidden) reasons.push('page-hidden');
  return reasons;
}

/**
 * ผลตัดสินพร้อมค่าที่ฉากใช้จริง
 * speed = uSpeed ของฉาก: ปานกลางช้าลงครึ่งหนึ่งตาม GRAPHICS-V7; ระดับอื่นใช้ค่าปกติ
 * หยุดแล้ว speed = 0 เสมอ (GRAPHICS-USTATE-001) — ตรงกับที่ ShaderGradientScene ส่งเข้า uSpeed จริง
 * (`animate ? speed : 0`) แผงจึงรายงานค่าที่ฉากใช้จริง ไม่ใช่ความเร็วจึงจะวิ่งถ้าไม่หยุด
 */
export function decideShaderMotion(inputs: ShaderMotionInputs): {
  animate: boolean;
  reasons: ShaderMotionReason[];
  speed: number;
} {
  const reasons = shaderMotionReasons(inputs);
  return {
    animate: reasons.length === 0,
    reasons,
    speed: reasons.length === 0 ? (inputs.quality === 'medium' ? 0.12 : 0.28) : 0,
  };
}

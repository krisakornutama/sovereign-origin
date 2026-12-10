"use client";

/**
 * GlassOrb — ประตูเดียวของฉาก 3D (React Three Fiber)
 *
 * หน้าเว็บใช้คอมโพเนนต์นี้เท่านั้น — ข้างในค่อยโหลด GlassOrbScene แบบ dynamic + ssr:false
 * พร้อมภาพแทน (placeholder) ที่เป็น gradient เบลอ เพื่อไม่ให้การ์ดกระพริบระหว่างรอ chunk
 *
 * ชั้นประหยัดพลังงาน:
 *   1) หยุดหมุนเมื่อผู้ใช้เปิด prefers-reduced-motion
 *   2) หยุดเรนเดอร์เมื่อเลื่อนออกนอกจอ (useOnScreen — ตัวเดียวกับ ShaderGradientBackdrop)
 *      ไม่งั้น canvas จะวาด 60 เฟรม/วิ ต่อไปแม้ผู้ใช้เลื่อนไปอ่านส่วนอื่นแล้ว
 */
import dynamic from "next/dynamic";
import { useReducedMotion } from "./useReducedMotion";
import { useGraphicsQuality } from "./useGraphicsQuality";
import { usePageHidden } from "./usePageHidden";
import { useOnScreen } from "./useOnScreen";
import { useBatterySaver } from "./useBatterySaver";
import type { GlassGradientPalette } from "./glassPalettes";

function OrbPlaceholder() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-28 w-28 rounded-full bg-gradient-to-br from-cyan-400/40 via-sky-500/30 to-emerald-400/20 blur-xl" />
    </div>
  );
}

const GlassOrbScene = dynamic(() => import("./GlassOrbScene"), {
  ssr: false,
  loading: () => <OrbPlaceholder />,
});

export type GlassOrbProps = {
  palette?: GlassGradientPalette;
  className?: string;
  /** ความสูงของกล่อง (px) — ต้องมีความสูงจริงไม่ใช่ auto ไม่งั้น canvas จะสูง 0 */
  height?: number;
};

export default function GlassOrb({ palette = "aurora", className = "", height = 320 }: GlassOrbProps) {
  const reduced = useReducedMotion();
  // GRAPHICS-V7 (ข้อ 2): ต่ำ = หยุดหมุน (demand เฟรมเดียว) · ปานกลาง = หมุนต่อแต่ลด dpr ลงฉาก
  const quality = useGraphicsQuality();
  // GRAPHICS-V8 (ข้อ 3): หน้าต่างไม่แสดงผล = หยุดหมุน (demand เฟรมเดียว) ด้วย
  const pageHidden = usePageHidden();
  // GRAPHICS-V15 (แผนข้อ 6): ถอดปลั๊ก = หยุดหมุนฉากนี้ ไม่เปลี่ยนระดับกราฟิกของผู้ใช้
  const batterySaver = useBatterySaver();
  // GRAPHICS-V11 (cleanup): ใช้ hook ตัวเดียวกับ ShaderGradientBackdrop — กติกาเดิมเป๊ะ
  // (เริ่ม true เฟรมแรกมีภาพ, ขอบเผื่อ 200px เริ่มวาดก่อนเลื่อนมาถึง)
  const { ref: boxRef, onScreen } = useOnScreen<HTMLDivElement>();

  return (
    <div ref={boxRef} className={`relative w-full ${className}`} style={{ height }}>
      <GlassOrbScene palette={palette} animate={!reduced && !pageHidden && onScreen && !batterySaver && quality !== 'low'} mode={quality} />
    </div>
  );
}

"use client";

/**
 * useLiveFps — วัดเฟรมปัจจุบันให้ผู้ใช้เห็นในหน้า Settings (GRAPHICS-V14 แผนข้อ 5)
 *
 * ทำไมต้องมี: คำเสนอ "เครื่องหน่วงอยู่ ลดกราฟิกไหม" (V9) จะน่าเชื่อขึ้นมากเมื่อผู้ใช้
 * เห็นตัวเลขเฟรมของเครื่องตัวเอง ว่าเฟรมคือภาพกี่ภาพต่อวินาที และต่ำกว่าเส้นที่ระบบ
 * ใช้เสนอ (20 เฟรม/วินาที) จริงหรือไม่ — วัดด้วย requestAnimationFrame ชุดเดียวกับ V9
 *
 * กติกา: ไม่นับช่วงหน้าต่างไม่แสดงผล (กลับมาแสดงผลต้องเดินสายเวลาใหม่) · หยุดวัดเมื่อ
 * ผู้เรียกปิด (enabled=false) · ไม่แตะระดับกราฟิกใด ๆ เป็นแค่ตัวอ่านอย่างเดียว
 * คืนค่าเฉลี่ยของหน้าต่างล่าสุด (ปัดเป็นจำนวนเต็ม) — 0 = ยังวัดไม่ได้/หยุดอยู่
 */
import { useEffect, useRef, useState } from "react";

const WINDOW_MS = 1000;

export function useLiveFps(enabled: boolean): number {
  const [fps, setFps] = useState(0);
  const cbRef = useRef(setFps);
  cbRef.current = setFps;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setFps(0);
      return;
    }

    let raf = 0;
    let disposed = false;
    let frames = 0;
    let windowStart = performance.now();

    const tick = (now: number) => {
      if (disposed) return;
      raf = window.requestAnimationFrame(tick);
      // ช่วงหน้าต่างไม่แสดงผล: ไม่นับ เหมือน V9 — เวลาที่ซ่อนไปไม่กลายเป็นเฟรมตก
      if (document.hidden) {
        frames = 0;
        windowStart = now;
        return;
      }
      frames++;
      if (now - windowStart >= WINDOW_MS) {
        const value = Math.round((frames * 1000) / (now - windowStart));
        cbRef.current(value);
        frames = 0;
        windowStart = now;
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, [enabled]);

  return fps;
}

export default useLiveFps;

"use client";

/**
 * useFpsWatch — วัดว่าเฟรมตกต่อเนื่องจริงหรือไม่ (GRAPHICS-V9 แผนข้อ 4)
 *
 * ทำไมต้องมี: ผู้ใช้ส่วนใหญ่ไม่รู้ว่าต้องกดเลือกระดับกราฟิกต่ำเมื่อเครื่องหน่วง
 * งานนี้วัดเฟรมจริงด้วย requestAnimationFrame เฉพาะตอนหน้าต่างแสดงผลเท่านั้น
 * แล้วรายงานผ่าน callback ครั้งเดียวว่า "ตกต่อเนื่อง" ให้ผู้เรียกตัดสินใจเสนอผู้ใช้
 *
 * กติกาเดิมต้องคงไว้:
 * - ไม่นับช่วงหน้าต่างไม่แสดงผล (document.hidden) — ต่อ GRAPHICS-V8 ที่หยุดงานทุกอย่างตอนซ่อน
 *   ดังนั้นตอนกลับมาแสดงผลต้องเดินสายเวลาใหม่ ไม่นับเวลาที่ซ่อนเป็นเฟรมตก
 * - ต้องตกต่อเนื่องครบหน้าต่างวัดหลายวินาที ไม่ใช่สะดุดครั้งเดียว
 * - callback เรียกครั้งเดียวต่อหนึ่งรอบวัด (ผู้เรียกจะจำเองว่าไม่ถามซ้ำในเซสชันเดียวกัน)
 *
 * ค่าเริ่มต้นฝั่ง server = ไม่แจ้งอะไร (กัน hydration mismatch แบบเดียวกับ useReducedMotion)
 */
import { useEffect, useRef } from "react";

// ต่ำกว่าเส้นนี้ถือว่าหน่วง (จอทั่วไป 60 เฟรม/วินาที ตกเหลือราว 20 = หน่วงชัดเจน)
const LOW_FPS = 20;
// ต้องตกต่อเนื่องหลายวินาทีติดกัน ไม่ใช่สะดุดแวบเดียว
const WINDOWS_TO_FIRE = 3;
// หนึ่งหน้าต่างวัดยาว 2 วินาที — ครบ 3 หน้าต่างติดกัน = หน่วงต่อเนื่องราว 6 วินาที
const WINDOW_MS = 2000;

export function useFpsWatch(enabled: boolean, onSustainedLow: () => void): void {
  const cbRef = useRef(onSustainedLow);
  cbRef.current = onSustainedLow;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let windowStart = last;
    let badWindows = 0; // sustained: จำนวนหน้าต่างวัดที่เฟรมตกต่อเนื่องกัน
    let fired = false;
    let disposed = false;

    const resetClock = (now: number) => {
      last = now;
      frames = 0;
      windowStart = now;
      badWindows = 0;
    };

    const tick = (now: number) => {
      if (disposed) return;
      raf = window.requestAnimationFrame(tick);
      // ช่วงหน้าต่างไม่แสดงผล: ไม่นับเฟรมเลย แค่เลื่อนเวลาเริ่มให้ปัจจุบันไว้เสมอ
      // (กลับมาแสดงผลจะนับจากศูนย์ — เวลาที่ซ่อนไปทั้งก้อนไม่กลายเป็นเฟรมตก)
      if (document.hidden) {
        last = now;
        windowStart = now;
        frames = 0;
        badWindows = 0;
        return;
      }
      frames++;
      last = now;
      if (now - windowStart >= WINDOW_MS) {
        const fps = (frames * 1000) / (now - windowStart);
        badWindows = fps < LOW_FPS ? badWindows + 1 : 0;
        frames = 0;
        windowStart = now;
        if (!fired && badWindows >= WINDOWS_TO_FIRE) {
          fired = true;
          cancelAnimationFrame(raf);
          cbRef.current();
          return;
        }
      }
    };

    const onVisible = () => {
      if (!document.hidden) resetClock(performance.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    raf = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
}

export default useFpsWatch;

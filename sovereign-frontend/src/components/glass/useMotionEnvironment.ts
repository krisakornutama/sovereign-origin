"use client";

/**
 * useMotionEnvironment — อ่านค่าดิบของสภาพแวดล้อมที่ทำให้ "แสงไม่ขยับ" (GRAPHICS-MOTION-001)
 *
 * ทำไมต้องมี: hook ที่มีอยู่ (useReducedMotion / usePageHidden / useOnScreen / useBatteryState)
 * บอกผลลัพธ์ว่า "หยุดหรือไม่" แต่ไม่บอกค่าดิบที่ใช้อธิบายสาเหตุให้ผู้ใช้เห็นเอง
 * แผงใน Settings ต้องแสดง: ค่าจริงของ matchMedia, ที่มาของการตัดสิน (OS vs override ในแอป),
 * document.visibilityState และ document.hasFocus() — ค่าหลังนี้คือสิ่งที่ทำให้การวัดรอบก่อน
 * หยุดเงียบ ๆ (หน้าต่างพื้นหลังถูก throttled rAF)
 *
 * ค่าเริ่มต้น = สถานะปกติ (ไม่ลดการเคลื่อนไหว / visible / มีโฟกัส) ให้ตรงฝั่ง server
 * แล้วค่อยปรับตามค่าจริงหลัง mount แบบเดียวกับ hook ตัวอื่นในโฟลเดอร์นี้
 * hook นี้ไม่เปลี่ยนพฤติกรรมฉากใด ๆ — อ่านค่าเพื่อรายงานเท่านั้น
 */
import { useEffect, useState } from "react";

export type MotionEnvironment = {
  /** ค่าดิบจาก matchMedia("(prefers-reduced-motion: reduce)") */
  mediaReduced: boolean;
  /** มี override ในแอป (desktop fx on) หรือไม่ — ไม่เปลี่ยน gate ของฉาก */
  fxOverrideOn: boolean;
  /** document.visibilityState ที่อ่านได้จริง */
  visibilityState: string;
  /** document.hasFocus() — false = หน้าต่างไม่ได้โฟกัส (rAF อาจถูกชะลอ) */
  focused: boolean;
};

const INITIAL: MotionEnvironment = {
  mediaReduced: false,
  fxOverrideOn: false,
  visibilityState: "visible",
  focused: true,
};

export function useMotionEnvironment(): MotionEnvironment {
  const [env, setEnv] = useState<MotionEnvironment>(INITIAL);

  // อ่านค่าจริงทุก render เมื่อมี window (เหตุผลเดียวกับ useReducedMotion):
  // ใน app:// ของ Electron state เริ่มต้น (mediaReduced=false) อาจค้างถ้า effect
  // รันก่อน media มีผลและไม่มี 'change' event ตามมา — แผงต้องโชว์ค่าที่อ่านได้ตอนนั้นจริง
  const liveMediaReduced =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : env.mediaReduced;

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

    const read = () =>
      setEnv({
        mediaReduced: mq ? mq.matches : false,
        fxOverrideOn: document.documentElement.dataset.fxMotion === "on",
        visibilityState: document.visibilityState,
        focused: typeof document.hasFocus === "function" ? document.hasFocus() : true,
      });
    read();

    const onMedia = () => read();
    if (mq) {
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMedia);
      else mq.addListener(onMedia);
    }
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    window.addEventListener("blur", read);
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-fx-motion"] });

    return () => {
      if (mq) {
        if (typeof mq.removeEventListener === "function") mq.removeEventListener("change", onMedia);
        else mq.removeListener(onMedia);
      }
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
      window.removeEventListener("blur", read);
      observer.disconnect();
    };
  }, []);

  return liveMediaReduced === env.mediaReduced ? env : { ...env, mediaReduced: liveMediaReduced };
}

export default useMotionEnvironment;

"use client";

/**
 * useReducedMotion — อ่านค่า prefers-reduced-motion ของ OS แบบ SSR-safe
 *
 * ทำไมต้องมี: ฉาก shader gradient กับ orb 3D วิ่งตลอดเวลา ถ้าผู้ใช้ตั้งค่า
 * "ลดการเคลื่อนไหว" (หรือเครื่องช้า/ใช้แบตเตอรี่) ระบบต้องหยุดให้เอง ไม่ใช่ฝืนเล่น
 *
 * ค่าเริ่มต้น = false ทั้งฝั่ง server และ hydrate รอบแรก แล้วค่อยปรับตามค่าจริงใน effect
 * — HTML ฝั่ง server กับ client จึงตรงกันเสมอ (ไม่เกิด hydration mismatch)
 *
 * REPACK-MOTIONPANEL-001 (13 ธ.ค. 69): ในหน้าต่าง app:// ของ Electron ถ้าเอกสารเริ่มโหลด
 * หลังมีการตั้งค่า prefers-reduced-motion แล้ว ค่าเริ่มต้น false จะค้างอยู่ใน state
 * จนกว่า effect จะรัน และ event 'change' อาจไม่ยิงซ้ำให้ — hook จึงต้องอ่านค่าจริงจาก
 * window.matchMedia ทุกครั้งที่ render (ถ้ามี) แทนการเชื่อ state ค้างค่าเริ่มต้น
 * การอ่านนี้ค่าตรงกันทั้ง server (ไม่มี window → false) และ client จึงไม่เกิด hydration mismatch
 * ส่วน effect ยังคอยฟัง event 'change' เพื่อปรับเมื่อ OS เปลี่ยนค่ากลางทาง
 */
import { useEffect, useState } from "react";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  // อ่านค่าจริงทุก render เมื่อมี window — กัน state ค่าเริ่มต้น (false) ค้าง
  // ในเคสที่ effect รันก่อน emulation/media มีผล หรือไม่มี 'change' event ตามมา
  // (แพ็ก Electron app:// พิสูจน์แล้วว่าเข้าเคสนี้: matchMedia อ่านได้ true แต่ gate ค้าง false)
  const liveReduced =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : reduced;

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);

    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    // Safari รุ่นเก่าไม่มี addEventListener บน MediaQueryList — ถอยไปใช้ addListener
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return liveReduced;
}

export default useReducedMotion;

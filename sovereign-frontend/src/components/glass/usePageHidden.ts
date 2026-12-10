"use client";

/**
 * usePageHidden — อ่านว่าหน้าต่าง/แท็บนี้ถูกแสดงอยู่หรือไม่ (GRAPHICS-V8 ข้อ 3)
 *
 * ทำไมต้องมี: ฉาก WebGL (พื้นหลังไล่สี/ลูกแก้ว 3D) วาดภาพต่อเนื่องแม้ผู้ใช้สลับไป
 * แอปอื่นแล้ว การกินการ์ดจอโดยไม่จำเป็นทำให้เครื่องร้อนและแบตไหล
 *
 * ค่าเริ่มต้น = false ทั้งฝั่ง server และ hydrate รอบแรก แล้วค่อยปรับตามค่าจริงใน effect
 * — HTML ฝั่ง server กับ client จึงตรงกันเสมอ (ไม่เกิด hydration mismatch) แบบเดียวกับ useReducedMotion
 */
import { useEffect, useState } from "react";

export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const sync = () => setHidden(document.hidden);
    sync();

    const onChange = () => sync();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  return hidden;
}

export default usePageHidden;

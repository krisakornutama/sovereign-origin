"use client";

/**
 * useOnScreen — อ่านว่าชิ้นนั้นอยู่บนจอที่ผู้ใช้เห็นอยู่หรือไม่ (GRAPHICS-V11 แผนข้อ 2)
 *
 * ทำไมต้องมี: ฉาก WebGL พื้นหลังไล่สีวิ่งต่อเนื่องแม้ผู้ใช้เลื่อนลงไปอ่านเนื้อหาข้างล่าง
 * ทำให้การ์ดจอทำงานตลอดโดยไม่มีใครเห็นภาพนั้นเลย ต่อจาก GRAPHICS-V8 ที่หยุดเมื่อ
 * ซ่อนทั้งหน้าต่าง — งานนี้หยุดเฉพาะชิ้นที่อยู่นอกจอ ไม่เปลี่ยนระดับกราฟิกของผู้ใช้
 *
 * วิธีใช้: คืนค่า ref ไปผูกกับกล่อง และค่า boolean บอกว่ากล่องนั้นตัดจอที่เห็นอยู่หรือไม่
 * ค่าเริ่มต้น = true (มีภาพตั้งแต่เฟรมแรก) แล้วปรับตามค่าจริงหลัง mount แบบเดียวกับ
 * usePageHidden/useReducedMotion — HTML ฝั่ง server กับไฮเดรตตรงกันเสมอ
 */
import { useEffect, useRef, useState } from "react";

export function useOnScreen<T extends HTMLElement = HTMLDivElement>(rootMargin = "200px") {
  const ref = useRef<T | null>(null);
  const [onScreen, setOnScreen] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setOnScreen(entry.isIntersecting);
      },
      // เผื่อขอบ 200px: เริ่มวาดก่อนเลื่อนมาถึง จะได้ไม่เห็นภาพนิ่งแวบแรก (แบบเดียวกับ GlassOrb)
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);

  return { ref, onScreen };
}

export default useOnScreen;

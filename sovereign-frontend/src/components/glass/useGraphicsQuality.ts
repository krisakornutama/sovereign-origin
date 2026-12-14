"use client";

/**
 * useGraphicsQuality — อ่านระดับกราฟิก V6 (ต่ำ/ปานกลาง/สูง) ให้คอมโพเนนต์ฉากเข้าใจ
 *
 * ทำไมต้องมี: ShaderGradientBackdrop / GlassOrb / GlassSurface เดิมเช็คแค่
 * prefers-reduced-motion ของ Windows ไม่รู้ระดับที่ผู้ใช้กดใน Settings/Sidebar/MobileNav
 * ทำให้หน้า /hover-cards ยังกินการ์ดจอทั้งที่ผู้ใช้กด "ต่ำ" แล้ว (ช่องว่างของสัญญา V6)
 *
 * วิธีอ่าน: เริ่มด้วย 'high' ให้ตรงฝั่ง server (กัน hydration mismatch) แล้วอ่านค่า
 * จริงจาก getGraphicsQuality() หลัง mount พร้อมฟังการเปลี่ยนของ html[data-graphics]
 * ด้วย MutationObserver — กดปุ่มระดับที่ไหนก็ตาม ฉากปรับทันทีโดยไม่ต้องรีโหลดหน้า
 */
import { useEffect, useState } from "react";
import { getGraphicsQuality, type GraphicsQuality } from "../../lib/config";

export function useGraphicsQuality(): GraphicsQuality {
  const [quality, setQuality] = useState<GraphicsQuality>("high");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setQuality(getGraphicsQuality());

    const read = () => setQuality(getGraphicsQuality());
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-graphics"],
    });
    // เผื่อค่าถูกเปลี่ยนตรงใน localStorage โดยไม่มี applyAppearance (โหมดทดสอบ)
    window.addEventListener("storage", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("storage", read);
    };
  }, []);

  return quality;
}

export default useGraphicsQuality;

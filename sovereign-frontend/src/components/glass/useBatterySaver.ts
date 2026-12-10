"use client";

/**
 * useBatterySaver — บอกว่าตอนนี้เครื่องถอดปลั๊กและไม่ได้ชาร์จอยู่หรือไม่ (GRAPHICS-V15 แผนข้อ 6)
 *
 * ทำไมต้องมี: ฉาก WebGL กินการ์ดจอและแบตเตอรี่ต่อเนื่อง งานนี้ใช้เฉพาะตอน
 * ผู้ใช้ถอดปลั๊กออกแล้ว — หยุดเฉพาะฉากเท่านั้น ไม่เปลี่ยนระดับกราฟิก V6 ของผู้ใช้
 * (ระดับยังเป็นของผู้ใช้เสมอ แบตหมดแล้วเสียบกลับมาฉากก็วิ่งต่อเอง)
 *
 * เบราว์เซอร์ที่ไม่มี navigator.getBattery (Firefox/Safari บางตัว) ต้องไม่พัง:
 * คืน false ตลอด = พฤติกรรมเดิมเป๊ะ ไม่มีอะไรเปลี่ยน
 * ค่าเริ่มต้น = false ทั้งฝั่ง server และไฮเดรตแรกแล้วค่อยปรับ (SSR-safe)
 */
import { useEffect, useState } from "react";

type BatteryLike = {
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

export function useBatterySaver(): boolean {
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const getBattery = (navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery;
    if (typeof getBattery !== "function") return; // เบราว์เซอร์นี้ไม่มี API แบต — ปล่อยพฤติกรรมเดิม

    let disposed = false;
    let battery: BatteryLike | null = null;

    const sync = () => {
      if (disposed || !battery) return;
      setSaving(!battery.charging);
    };
    const onChargingChange = () => sync();

    getBattery()
      .then((b) => {
        if (disposed) return;
        battery = b;
        sync();
        battery.addEventListener?.("chargingchange", onChargingChange);
      })
      .catch(() => {
        /* อ่านสถานะแบตไม่ได้ — ปล่อยพฤติกรรมเดิม ไม่พังแอป */
      });

    return () => {
      disposed = true;
      battery?.removeEventListener?.("chargingchange", onChargingChange);
    };
  }, []);

  return saving;
}

export default useBatterySaver;

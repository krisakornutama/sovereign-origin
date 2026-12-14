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
 *
 * GRAPHICS-MOTION-001: เพิ่ม useBatteryState ที่คืนค่าดิบ (รองรับ/ชาร์จอยู่/เปอร์เซ็นต์)
 * ให้แผงใน Settings แสดงของจริง — useBatterySaver ยังคืน boolean ตัวเดิม (พฤติกรรมไม่เปลี่ยน)
 */
import { useEffect, useState } from "react";

type BatteryLike = {
  charging: boolean;
  level?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

export type BatteryState = {
  /** เบราว์เซอร์มี navigator.getBattery และอ่านค่าได้แล้ว */
  supported: boolean;
  /** กำลังชาร์จอยู่หรือไม่ (null = ยังไม่รู้/ไม่มี API) */
  charging: boolean | null;
  /** ระดับแบต 0..1 (null = ยังไม่รู้/ไม่มี API) */
  level: number | null;
  /** ผลสรุปแบบเดิม: ถอดปลั๊กอยู่ = true */
  saving: boolean;
};

export function useBatteryState(): BatteryState {
  const [state, setState] = useState<BatteryState>({ supported: false, charging: null, level: null, saving: false });

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const getBattery = (navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery;
    if (typeof getBattery !== "function") return; // เบราว์เซอร์นี้ไม่มี API แบต — ปล่อยพฤติกรรมเดิม

    let disposed = false;
    let battery: BatteryLike | null = null;

    const sync = () => {
      if (disposed || !battery) return;
      setState({
        supported: true,
        charging: battery.charging,
        level: typeof battery.level === "number" ? battery.level : null,
        saving: !battery.charging,
      });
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

  return state;
}

export function useBatterySaver(): boolean {
  return useBatteryState().saving;
}

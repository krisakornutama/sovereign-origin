// useLiveFps — วัดเฟรมต่อวินาที (FPS) ของเครื่องนี้แบบสด สำหรับแผง "ระดับกราฟิก" (GRAPHICS-V14)
// คืนค่า 0 จนกว่าจะครบอย่างน้อย 1 วินาที เพื่อไม่ให้ตัวเลขกระพริบตอนโหลด
import { useEffect, useState } from "react";

export function useLiveFps(enabled: boolean = true): number {
  const [fps, setFps] = useState(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof requestAnimationFrame === "undefined") {
      return;
    }
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enabled]);

  return fps;
}

export default useLiveFps;
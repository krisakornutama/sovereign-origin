"use client";

// MotionStatusPanel — แผง "ทำไมแสงไม่ขยับ" ในหน้า Settings (GRAPHICS-MOTION-001)
//
// ทำไมต้องมี: เคยเสียเวลาหลายรอบเพราะวัดการเคลื่อนไม่ได้แล้วไม่รู้สาเหตุ
// (Windows เปิด reduced-motion / หน้าต่างถูกซ่อน / ฉากนอกจอ / ระดับต่ำ)
// แผงนี้แสดงค่าจริงของทุกเงื่อนไขและสรุปว่าตอนนี้หยุดเพราะอะไร
//
// กติกา: สูตรตัดสินมาจาก `decideShaderMotion` ตัวเดียวกับที่ ShaderGradientBackdrop ใช้
// ไม่คำนวณซ้ำในไฟล์นี้ — ถ้าค่าในแผงกับของจริงไม่ตรงกัน เทสต์และด่านกลาง
// (tools/graphics/proof.mjs) จะจับได้
import { useLanguageStore } from "../../stores/useLanguageStore";
import { decideShaderMotion, type ShaderMotionReason } from "./shaderMotion";
import { useShaderMotionGates } from "./useShaderMotionGates";
import { useBatteryState } from "./useBatterySaver";
import { useOnScreen } from "./useOnScreen";

const REASON_TEXT: Record<ShaderMotionReason, { key: string; fallback: string }> = {
  "reduced-motion": { key: "settings.graphics.motion.reasonReduced", fallback: "ระบบตั้ง \"ลดการเคลื่อนไหว\"" },
  "power-saver": { key: "settings.graphics.motion.reasonBattery", fallback: "ถอดปลั๊ก (ประหยัดแบต)" },
  offscreen: { key: "settings.graphics.motion.reasonOffscreen", fallback: "ฉากอยู่นอกจอ" },
  "low-quality": { key: "settings.graphics.motion.reasonLow", fallback: "ระดับกราฟิกต่ำ" },
  "page-hidden": { key: "settings.graphics.motion.reasonHidden", fallback: "หน้าต่างถูกซ่อน" },
};

type GateRow = {
  id: string;
  label: string;
  active: boolean;
  detail: string;
};

export default function MotionStatusPanel() {
  const t = useLanguageStore((s) => s.t);
  const gates = useShaderMotionGates();
  const battery = useBatteryState();
  const { ref, onScreen } = useOnScreen<HTMLDivElement>("200px");
  const decision = decideShaderMotion({ ...gates, onScreen });
  const reasonText = decision.reasons.map((r) => t(REASON_TEXT[r].key, REASON_TEXT[r].fallback));

  const rows: GateRow[] = [
    {
      id: "reduced",
      label: t("settings.graphics.motion.reduced", "ลดการเคลื่อนไหวของระบบ"),
      active: gates.reduced,
      detail: `prefers-reduced-motion: reduce = ${gates.reduced}`,
    },
    {
      id: "battery",
      label: t("settings.graphics.motion.battery", "ประหยัดแบต (ถอดปลั๊ก)"),
      active: gates.batterySaver,
      detail: battery.supported
        ? `charging = ${battery.charging} · level = ${battery.level === null ? "—" : Math.round(battery.level * 100) + "%"}`
        : t("settings.graphics.motion.batteryUnsupported", "เบราว์เซอร์นี้ไม่มี API แบต → ปิดเงื่อนไขนี้"),
    },
    {
      id: "offscreen",
      label: t("settings.graphics.motion.offscreen", "อยู่นอกจอ"),
      active: !onScreen,
      detail: `isIntersecting = ${onScreen} · rootMargin = 200px`,
    },
    {
      id: "quality",
      label: t("settings.graphics.motion.quality", "ระดับกราฟิกต่ำ"),
      active: gates.quality === "low",
      detail: `sovereign-graphics-quality = ${gates.quality}`,
    },
    {
      id: "hidden",
      label: t("settings.graphics.motion.hidden", "หน้าต่างถูกซ่อน (V8)"),
      active: gates.pageHidden,
      detail: `document.hidden = ${gates.pageHidden}`,
    },
  ];

  return (
    <div
      ref={ref}
      className="card p-3 space-y-2"
      data-shader-motion={decision.animate ? "moving" : "stopped"}
      data-shader-motion-reasons={decision.reasons.join(",") || "none"}
      data-shader-motion-speed={String(decision.animate ? decision.speed : 0)}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-semibold text-gray-300">
          {t("settings.graphics.motion.title", "ทำไมแสงไม่ขยับ")}
        </h3>
        <span className={`text-[11px] ${decision.animate ? "text-emerald-300" : "text-amber-300"}`} data-shader-motion-summary="1">
          {decision.animate
            ? t("settings.graphics.motion.moving", "ไม่หยุด — ฉากกำลังเคลื่อน (uSpeed={speed})", { speed: decision.animate ? decision.speed : 0 })
            : t("settings.graphics.motion.stopped", "หยุดเพราะ: {reasons}", { reasons: reasonText.join(" + ") })}
        </span>
      </div>

      <ul className="space-y-1">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-baseline justify-between gap-3 text-[11px]"
            data-motion-gate={row.id}
            data-gate-value={row.active ? "on" : "off"}
          >
            <span className={row.active ? "text-amber-300" : "text-gray-400"}>
              {row.active ? "●" : "○"} {row.label}
            </span>
            <span className="font-mono text-[10px] text-gray-500 text-right break-all">{row.detail}</span>
          </li>
        ))}
      </ul>

      <p className="text-[10px] text-gray-500">
        {t(
          "settings.graphics.motion.note",
          "ค่าทั้งหมดอ่านจาก hook ชุดเดียวกับฉากพื้นหลังจริง ไม่ใช่ค่าที่พิมพ์ไว้ — เงื่อนไขใดทำงาน ฉากจะหยุดทันที",
        )}
      </p>
    </div>
  );
}

"use client";

// MotionStatusPanel — แผง "ทำไมแสงไม่ขยับ" ในหน้า Settings (GRAPHICS-MOTION-001)
//
// ทำไมต้องมี: เคยเสียเวลาหลายรอบเพราะวัดการเคลื่อนไม่ได้แล้วไม่รู้สาเหตุ
// (Windows เปิด reduced-motion / หน้าต่างถูกซ่อนหรือไม่ถูกโฟกัส / ฉากนอกจอ / ระดับต่ำ)
// แผงนี้แสดงค่าจริงของทุกเงื่อนไข พร้อม "ที่มา" ของค่า และสรุปว่าตอนนี้หยุดเพราะอะไร
// ถ้าไม่มีเงื่อนไขใดทำงาน แผงบอกตรง ๆ ว่า "ไม่มีเงื่อนไขใดหยุดแสง" — ไม่ปล่อยให้เดา
//
// กติกา: สูตรตัดสินมาจาก `decideShaderMotion` ตัวเดียวกับที่ ShaderGradientBackdrop ใช้
// ไม่คำนวณซ้ำในไฟล์นี้ — ถ้าค่าในแผงกับของจริงไม่ตรงกัน เทสต์และด่านกลาง
// (tools/graphics/proof.mjs) จะจับได้
// hook ที่ใช้: useShaderMotionGates (gate จริง), useBatteryState (ค่าแบตดิบ),
// useOnScreen (ค่าตัดจอของกล่องนี้), useMotionEnvironment (ค่าดิบของ OS/หน้า/โฟกัส)
import { useEffect, useState } from "react";
import { getPerfAccepted, type GraphicsQuality } from "../../lib/config";
import { useLanguageStore } from "../../stores/useLanguageStore";
import { decideShaderMotion, type ShaderMotionReason } from "./shaderMotion";
import { useShaderMotionGates } from "./useShaderMotionGates";
import { useBatteryState } from "./useBatterySaver";
import { useMotionEnvironment } from "./useMotionEnvironment";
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
  /** ที่มาของค่าที่ใช้ตัดสิน (อ่านได้จาก data-gate-source) */
  source: string;
  /** เส้นที่ใช้ตัดสิน (อ่านได้จาก data-gate-threshold) */
  threshold: string;
};

export default function MotionStatusPanel() {
  const t = useLanguageStore((s) => s.t);
  const gates = useShaderMotionGates();
  const battery = useBatteryState();
  const env = useMotionEnvironment();
  const { ref, onScreen } = useOnScreen<HTMLDivElement>("200px");
  const decision = decideShaderMotion({ ...gates, onScreen });
  const reasonText = decision.reasons.map((r) => t(REASON_TEXT[r].key, REASON_TEXT[r].fallback));

  // ที่มาของระดับกราฟิก: ผู้ใช้เลือกเอง หรือจำจากการกดยอมลดเพราะเครื่องช้า (V12)
  const [perfAccepted, setPerfAccepted] = useState<GraphicsQuality | null>(null);
  useEffect(() => {
    setPerfAccepted(getPerfAccepted());
  }, [gates.quality]);

  const levelPct = battery.level === null ? "—" : Math.round(battery.level * 100) + "%";
  const qualitySource =
    perfAccepted && perfAccepted === gates.quality
      ? t("settings.graphics.motion.sourcePerf", "จำจากการลดเพราะเครื่องช้า (V12)")
      : t("settings.graphics.motion.sourceUser", "ผู้ใช้เลือกเอง");

  const rows: GateRow[] = [
    {
      id: "reduced",
      label: t("settings.graphics.motion.reduced", "ลดการเคลื่อนไหวของระบบ"),
      active: gates.reduced,
      detail:
        `matchMedia("(prefers-reduced-motion: reduce)") = ${env.mediaReduced}` +
        ` · gate = ${gates.reduced ? "on" : "off"}` +
        ` · source = OS media query` +
        (env.fxOverrideOn ? ` · in-app override data-fx-motion=on (ไม่เปลี่ยน gate นี้)` : ` · in-app override = off`),
      source: env.fxOverrideOn ? "os-media-query+in-app-override" : "os-media-query",
      threshold: "matches === true",
    },
    {
      id: "battery",
      label: t("settings.graphics.motion.battery", "ประหยัดแบต (ถอดปลั๊ก)"),
      active: gates.batterySaver,
      detail: battery.supported
        ? `navigator.getBattery: charging = ${battery.charging} · level = ${levelPct} · gate batterySaver = ${gates.batterySaver ? "on" : "off"}`
        : t(
            "settings.graphics.motion.batteryUnsupported",
            "navigator.getBattery = ไม่มีในเบราว์เซอร์นี้ · gate batterySaver = off (API แบต ไม่พร้อม)",
          ),
      source: battery.supported ? "navigator.getBattery" : "unavailable",
      threshold: "charging === false",
    },
    {
      id: "offscreen",
      label: t("settings.graphics.motion.offscreen", "อยู่นอกจอ"),
      active: !onScreen,
      detail: `IntersectionObserver isIntersecting = ${onScreen} · rootMargin = 200px`,
      source: "IntersectionObserver",
      threshold: "isIntersecting === false",
    },
    {
      id: "quality",
      label: t("settings.graphics.motion.quality", "ระดับกราฟิกต่ำ"),
      active: gates.quality === "low",
      detail: `sovereign-graphics-quality = ${gates.quality} · threshold: หยุดเมื่อ === "low" · source = ${qualitySource}`,
      source: perfAccepted && perfAccepted === gates.quality ? "perf-accepted" : "user",
      threshold: 'level === "low"',
    },
    {
      id: "hidden",
      label: t("settings.graphics.motion.hidden", "หน้าต่างถูกซ่อน (V8)"),
      active: gates.pageHidden,
      detail:
        `document.hidden = ${gates.pageHidden} · visibilityState = ${env.visibilityState}` +
        ` · document.hasFocus() = ${env.focused}` +
        ` — โฟกัสหลุดอย่างเดียวทำให้ rAF ชะลอ/หยุดชั่วคราว ไม่ใช่เงื่อนไขหยุดของฉาก`,
      source: "document.visibilityState+hasFocus",
      threshold: "document.hidden === true",
    },
  ];

  return (
    <div
      ref={ref}
      className="card p-3 space-y-2"
      data-shader-motion={decision.animate ? "moving" : "stopped"}
      data-shader-motion-reasons={decision.reasons.join(",") || "none"}
      data-shader-motion-speed={String(decision.animate ? decision.speed : 0)}
      data-motion-verdict={decision.animate ? "clear" : "blocked"}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-semibold text-gray-300">
          {t("settings.graphics.motion.title", "ทำไมแสงไม่ขยับ")}
        </h3>
        <span className={`text-[11px] ${decision.animate ? "text-emerald-300" : "text-amber-300"}`} data-shader-motion-summary="1">
          {decision.animate
            ? t("settings.graphics.motion.clear", "ไม่มีเงื่อนไขใดหยุดแสง — ควรเคลื่อน (uSpeed={speed})", {
                speed: decision.speed,
              })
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
            data-gate-source={row.source}
            data-gate-threshold={row.threshold}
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

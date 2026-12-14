"use client";

// GraphicsPanel — บล็อก "ระดับกราฟิก" ที่ย้ายออกจาก settings.tsx (GRAPHICS-MOTION-001)
// เหตุผล: settings.tsx อยู่ที่ 733/800 บรรทัด เพิ่มสวิตช์อีกตัวเดียวก็ชนเพดาน frontend-gate
// พฤติกรรมเดิมครบ: ปุ่ม 3 ระดับ, คำอธิบายแต่ละระดับ, ตัววัดเฟรม (V14), ป้ายจำเครื่องช้า (V12)
// และเพิ่มแผง "ทำไมแสงไม่ขยับ" ที่อ่านค่าจริงจาก hook ชุดเดียวกับฉาก
import type { ReactNode } from "react";
import { useLanguageStore } from "../../stores/useLanguageStore";
import { useLiveFps } from "../../hooks/useLiveFps";
import type { GraphicsQuality } from "../../lib/config";

type GraphicsPanelProps = {
  quality: GraphicsQuality;
  onPick: (next: GraphicsQuality) => void;
  perfAccepted: boolean;
  /** แผง "ทำไมแสงไม่ขยับ" — หน้าส่งเข้ามา (page → glass ได้ตามกฎ import-layers) */
  children?: ReactNode;
};

export default function GraphicsPanel({ quality, onPick, perfAccepted, children }: GraphicsPanelProps) {
  const t = useLanguageStore((s) => s.t);
  // GRAPHICS-V14 (แผนข้อ 5): เฟรมปัจจุบันของเครื่องนี้ (ภาพต่อวินาที) ให้ผู้ใช้เห็นเองว่าเครื่องลื่นแค่ไหน
  const liveFps = useLiveFps(true);

  return (
    <section className="panel p-5 space-y-4">
      <h2 className="text-sm font-semibold text-gray-200">{t("settings.graphics.title", "ระดับกราฟิก")}</h2>
      <div className="flex gap-3">
        {(["low", "medium", "high"] as GraphicsQuality[]).map((q) => (
          <button key={q} onClick={() => onPick(q)} className={quality === q ? "btn-primary" : "btn-secondary"}>
            {q === "low"
              ? t("settings.graphics.low", "ต่ำ")
              : q === "medium"
                ? t("settings.graphics.medium", "ปานกลาง")
                : t("settings.graphics.high", "สูง")}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500">
        {quality === "low"
          ? t("settings.graphics.hintLow", "ต่ำ: หยุดการเคลื่อนไหวและเงาเรืองทั้งหมด เร็วที่สุด (เหมาะกับเครื่องที่แลค)")
          : quality === "medium"
            ? t("settings.graphics.hintMedium", "ปานกลาง: แสงรอบการ์ดหยุดนิ่ง เงาลดลง ยังดูหรูแต่เบากว่า")
            : t("settings.graphics.hintHigh", "สูง: เอฟเฟกต์ครบทุกอย่าง หรูหราที่สุด (ค่าเริ่มต้น)")}
      </p>
      {/* GRAPHICS-V14 (แผนข้อ 5) + V12 (ข้อ 3): ตัววัดเฟรมสด + ป้ายจำเครื่องช้า */}
      <p className="text-xs text-gray-400" data-fps-meter="1">
        {t("settings.graphics.fpsNow", "เฟรมตอนนี้")}: <span className="readout text-emerald-300">{liveFps > 0 ? liveFps : "—"}</span>{" "}
        {t("settings.graphics.fpsUnit", "เฟรม/วินาที")}
        {liveFps > 0 && liveFps < 20
          ? ` — ${t("settings.graphics.fpsLow", "ต่ำกว่าเส้น 20 เฟรม/วินาทีที่ระบบใช้เตือนว่าเครื่องหน่วง")}`
          : ""}
      </p>
      {perfAccepted && (
        <p className="text-xs text-amber-300" data-perf-accepted="1">
          {t(
            "settings.graphics.perfAcceptedNotice",
            "ระดับนี้จำไว้จากครั้งก่อนที่คุณกดลดเพราะเครื่องหน่วง เปลี่ยนระดับด้านบนได้ทันที ระบบไม่บังคับ",
          )}
        </p>
      )}
      {children}
    </section>
  );
}

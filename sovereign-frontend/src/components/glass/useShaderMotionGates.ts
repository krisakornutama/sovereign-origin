"use client";

// useShaderMotionGates — รวม "สวิตช์หยุดฉาก" ทุกตัวจาก hook ที่มีอยู่แล้วที่เดียว
// ตัวฉากจริง (ShaderGradientBackdrop) และแผงอธิบายใน Settings ใช้ hook นี้ตัวเดียวกัน
// จึงเห็นค่าเดียวกันเสมอ — ไม่มีการคำนวณซ้ำคนละสูตร
//
// onScreen ไม่อยู่ในนี้เพราะเป็นค่าของ "ชิ้นนั้น" (ต้องผูก ref กับกล่องจริง)
// ผู้เรียกส่งค่า onScreen เข้า decideShaderMotion เอง
import { useBatterySaver } from "./useBatterySaver";
import { useGraphicsQuality } from "./useGraphicsQuality";
import { usePageHidden } from "./usePageHidden";
import { useReducedMotion } from "./useReducedMotion";
import type { ShaderMotionQuality } from "./shaderMotion";

export type ShaderMotionGates = {
  reduced: boolean;
  pageHidden: boolean;
  batterySaver: boolean;
  quality: ShaderMotionQuality;
};

export function useShaderMotionGates(): ShaderMotionGates {
  const reduced = useReducedMotion();
  const pageHidden = usePageHidden();
  const batterySaver = useBatterySaver();
  const quality = useGraphicsQuality();
  return { reduced, pageHidden, batterySaver, quality };
}

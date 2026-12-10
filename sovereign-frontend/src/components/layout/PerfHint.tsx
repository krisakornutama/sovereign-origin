"use client";

// PerfHint — เสนอลดระดับกราฟิกลงหนึ่งระดับเมื่อเฟรมตกต่อเนื่องจนเครื่องหน่วงจริง (GRAPHICS-V9 แผนข้อ 4)
// กติกาแรกของงานนี้: ห้ามบังคับเปลี่ยน — ระดับเปลี่ยนเฉพาะตอนผู้ใช้กดปุ่มลด ผ่าน setGraphicsQuality/applyAppearance เดิม (V6)
// กดปิด/ปฏิเสธแล้วจำไว้ใน sessionStorage ตลอดเซสชันเดียวกันจะไม่ถามซ้ำ · เฟรมปกติไม่เห็นอะไรเลย
// เหนือกว่าเสมอ: ระดับต่ำ (ไม่มีอะไรให้ลดแล้ว) · Windows reduced-motion · ช่วงหน้าต่างไม่แสดงผล (GRAPHICS-V8)
// ติดตั้งครั้งเดียวที่ _app.tsx ทุกหน้า — ผู้ใช้ไม่ต้องตั้งค่าอะไรเพิ่มเพื่อเปิดใช้
import { useCallback, useEffect, useState } from 'react';
import { applyAppearance, setGraphicsQuality } from '../../lib/config';
import { useFpsWatch } from '../../hooks/useFpsWatch';
import { useGraphicsQuality } from '../glass/useGraphicsQuality';
import { usePageHidden } from '../glass/usePageHidden';
import { useReducedMotion } from '../glass/useReducedMotion';
import { useLanguageStore } from '../../stores/useLanguageStore';
import Icon from '../ui/Icon';

// ปฏิเสธไปแล้วในเซสชันนี้ = ไม่ถามซ้ำในเซสชันเดียวกัน (ปิดแอปเปิดใหม่ถามได้อีกครั้ง)
const DISMISSED_KEY = 'sovereign-perf-hint-dismissed';
// GRAPHICS-V12 (แผนข้อ 3): ผู้ใช้กดยอมลดแล้วจำข้ามการเปิดแอปไว้ใน localStorage
// เครื่องช้าจะได้ไม่ต้องเริ่มที่ระดับสูงแล้วหน่วงทุกครั้งที่เปิดแอป — ระดับที่ลดไปอยู่
// ใน sovereign-graphics-quality (V6) อยู่แล้ว คีย์นี้เก็บแค่ "ที่มา" ให้หน้า Settings อธิบายได้\n// ว่าลดเพราะเครื่องช้า และคืนระดับสูงเองได้ทุกครั้ง (ผู้ใช้ไม่เสียการควบคุม)

function alreadyDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberDismissed(sessionOnly: true): void {
  try {
    if (sessionOnly) sessionStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    /* sessionStorage ใช้ไม่ได้ = จำข้ามการถามซ้ำไม่ได้ (ปล่อยตามนั้น ไม่พัง) */
  }
}

export default function PerfHint() {
  const t = useLanguageStore((s) => s.t);
  const quality = useGraphicsQuality();
  const reduced = useReducedMotion();
  const pageHidden = usePageHidden();
  const [suggested, setSuggested] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  // เปิดอ่านตอน mount ครั้งเดียว — ตอนนี้คือผู้ใช้ปฏิเสธไปแล้วในเซสชันเดียวกันหรือยัง
  useEffect(() => {
    setDismissed(alreadyDismissed());
  }, []);

  // GRAPHICS-V9-fix (10/12/69): ในแอป desktop ที่ fx เปิดอยู่ (data-fx-motion=on ตามคำสั่งเจ้าของ
  // แม้ Windows จะเปิด reduced-motion ไว้) เครื่องหน่วงจริงก็ยังต้องเห็นคำเสนอ — ใช้กติกา
  // เดียวกับเอฟเฟกต์ V3-V6 (fxMotion ตั้ง on เฉพาะ app:// และไม่ใช่ระดับต่ำ)
  // เว็บปกติที่เคารพ OS (ไม่มี data-fx-motion=on) ยังถูกบล็อกโดย reduced-motion เหมือนเดิม
  const [desktopFxOn, setDesktopFxOn] = useState(false);
  useEffect(() => {
    const read = () => setDesktopFxOn(document.documentElement.dataset.fxMotion === 'on');
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-fx-motion'] });
    return () => observer.disconnect();
  }, []);
  const allowReducedWhenDesktopFxOn = desktopFxOn;
  const osBlocks = reduced && !allowReducedWhenDesktopFxOn;
  // เงื่อนไขเหนือกว่า: ระดับต่ำไม่มีอะไรให้ลดแล้ว · reduced-motion ห้ามเสนอ (เว้น desktop fx-on ตามกติกาเอฟเฟกต์) · ซ่อนหน้าต่างไม่วัด
  const watching = quality !== 'low' && !osBlocks && !pageHidden && !dismissed && !suggested;

  const onSustainedLow = useCallback(() => {
    setSuggested(true);
  }, []);

  useFpsWatch(watching, onSustainedLow);

  // ปฏิเสธ/ปิด: ไม่เปลี่ยนระดับกราฟิกใด ๆ และจำไว้ทั้งเซสชันว่าจะไม่ถามซ้ำ
  const decline = () => {
    rememberDismissed(true);
    setDismissed(true);
    setSuggested(false);
  };

  // ผู้ใช้กดลดเท่านั้นจึงค่อยเปลี่ยนระดับลงหนึ่งขั้นด้วยกลไก V6 เดิม
  // (สูง -> ปานกลาง, ปานกลาง -> ต่ำ) — ห้ามทำจาก useEffect โดยเด็ดขาด
  const accept = () => {
    const next = quality === 'high' ? 'medium' : 'low';
    setGraphicsQuality(next);
    applyAppearance();
    // GRAPHICS-V12: จำไว้ข้ามการเปิดแอปว่าลดระดับนี้เพราะเครื่องช้า (ผู้ใช้กดยอมเอง)
    try {
      localStorage.setItem('sovereign-perf-accepted', JSON.stringify({ level: next, at: new Date().toISOString() }));
    } catch {
      /* localStorage ใช้ไม่ได้ = ระดับยังลดตามปกติ แค่จำที่มาไม่ได้ (ปล่อยตามนั้น ไม่พัง) */
    }
    setSuggested(false);
  };

  if (!suggested || dismissed || quality === 'low' || osBlocks || pageHidden) return null;

  const targetLabel =
    quality === 'high'
      ? t('settings.graphics.medium', 'ปานกลาง')
      : t('settings.graphics.low', 'ต่ำ');

  return (
    <div
      role="status"
      data-perf-hint="1"
      className="fixed bottom-20 right-4 z-50 w-[min(320px,calc(100vw-2rem))] rounded-xl border border-emerald-700/60 bg-gray-900/95 p-3 shadow-2xl backdrop-blur-md md:bottom-4"
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-amber-300">
          <Icon name="gauge" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-100">
            {t('graphics.perfHint.title', 'เครื่องหน่วงอยู่ ลดกราฟิกไหม')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-gray-400">
            {t(
              'graphics.perfHint.body',
              'เฟรมตกต่อเนื่องอยู่พักหนึ่งแล้ว ระบบยังไม่เปลี่ยนอะไรเอง กดลดเพื่อปรับระดับกราฟิกลงหนึ่งระดับให้เครื่องลื่นขึ้น หรือกดปิดเพื่อใช้ระดับเดิมต่อไป'
            )}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={accept}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              {t('graphics.perfHint.accept', 'ลดกราฟิก')} ({targetLabel})
            </button>
            <button
              type="button"
              onClick={decline}
              className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:bg-gray-800"
            >
              {t('graphics.perfHint.decline', 'ใช้ระดับเดิม')}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={decline}
          aria-label={t('graphics.perfHint.close', 'ปิด')}
          className="shrink-0 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-800 hover:text-gray-200"
        >
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useAuthStore } from '../stores/useAuthStore';
import { useFeatureStore } from '../stores/useFeatureStore';
import { authFetch } from '../lib/apiFetch';
import { useLanguageStore } from '../stores/useLanguageStore';
import { usePolling } from '../hooks/usePolling';

/**
 * ป้ายแจ้งเตือนทั่วทั้งแอป: เมื่อมีงาน AI ทำงานเบื้องหลัง จะแสดง badge มุมขวาล่าง
 * (ทุกหน้า) พร้อม Browser Notification ตอนเริ่ม/เสร็จ — คลิกไปหน้า AI Agent
 */
export default function AgentBackgroundBadge() {
  const { isAuthenticated, isHydrated, token } = useAuthStore();
  const granted = useFeatureStore((s) => s.granted);
  const [activeCount, setActiveCount] = useState(0);
  const [show, setShow] = useState(false);
  const prevActive = useRef(0);
  const notifiedIds = useRef<Set<string>>(new Set());
  // ผู้ใช้ที่ไม่มีสิทธิ์ /ai-agent จะโดน 403 ทุกครั้งที่ถามงานนี้ — หยุดถามหลัง 403 ครั้งแรก
  // ไม่งั้น console ของทุกหน้า (รวม /business-tax) จะมี error ค้างตลอดเวลา
  const forbiddenRef = useRef(false);
  // GRAPHICS-V8 (ข้อ 3): ตัวถามงานล่าสุด (เก็บไว้ให้ usePolling + pauseWhenHidden เรียกต่อ)
  const checkRef = useRef<() => Promise<void>>(async () => {});
  const t = useLanguageStore((s) => s.t);
  const router = useRouter();

  // ดึงรายการงาน AI ครั้งเดียวเป็นจุดเดียว — คืน null เมื่อโดนปฏิเสธ (403) หรือออฟไลน์
  const fetchAgentJobs = async (): Promise<any[] | null> => {
    if (forbiddenRef.current) return null;
    try {
      const res = await authFetch(`${process.env.NEXT_PUBLIC_API_URL}/api/agent/jobs`);
      if (res.status === 403) {
        forbiddenRef.current = true;
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      return Array.isArray(data.jobs) ? data.jobs : [];
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !token) return;
    // ยังไม่รู้สิทธิ์ (null) → รอผล /api/features/me ก่อน อย่าเพิ่งถามงาน
    // รู้แล้วว่าไม่มีสิทธิ์ /ai-agent → ไม่ถามเลย (กัน 403 ครั้งแรกด้วย)
    if (granted === null) return;
    if (!useFeatureStore.getState().has('/ai-agent')) return;

    let cancelled = false;
    const check = async () => {
      try {
        const jobs = await fetchAgentJobs();
        if (!jobs || cancelled) return;
        const active = jobs.filter((j) => j.status === 'queued' || j.status === 'running');
        const activeIds = active.map((j) => j.id);
        const finishedIds = jobs
          .filter((j) => (j.status === 'done' || j.status === 'error' || j.status === 'cancelled') && notifiedIds.current.has(j.id))
          .map((j) => j.id);

        if (prevActive.current === 0 && activeIds.length > 0) {
          // เริ่มทำงานใหม่ → แจ้งเตือน
          try {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(t('app.badge.notifStartedTitle', '🤖 AI ทำงานเบื้องหลัง'), {
                body: t('app.badge.notifStartedBody', '{n} งานกำลังรัน — ไปหน้าอื่นต่อได้เลย', { n: activeIds.length }),
              });
            }
          } catch {
            /* ignore */
          }
        } else if (prevActive.current > 0 && activeIds.length === 0 && finishedIds.length > 0) {
          // เสร็จหมด → แจ้งเตือน
          try {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(t('app.badge.notifDoneTitle', '✅ AI ทำงานเบื้องหลังเสร็จ'), {
                body: t('app.badge.notifDoneBody', 'เสร็จ {n} งาน — ดูผลได้ที่หน้า AI Agent', { n: finishedIds.length }),
              });
            }
          } catch {
            /* ignore */
          }
        }

        // จำ id งานที่เคย active ไว้ (เพื่อรู้ว่างานไหนเพิ่งเสร็จ)
        activeIds.forEach((id) => notifiedIds.current.add(id));
        if (activeIds.length === 0 && prevActive.current > 0) {
          notifiedIds.current.clear();
        }

        prevActive.current = activeIds.length;
        setActiveCount(activeIds.length);
        setShow(activeIds.length > 0);
      } catch {
        /* ออฟไลน์ — เงียบ */
      }
    };

    // ขอสิทธิ์ notification ครั้งแรกเมื่อมีงาน (ไม่รบกวนตอนยังไม่มี)
    if ('Notification' in window && Notification.permission === 'default') {
      // รอจนกว่าจะมีงานจริง ๆ — ตรวจผ่าน timeout ครั้งแรก
      const t = setTimeout(() => {
        const req = async () => {
          try {
            const jobs = await fetchAgentJobs();
            const hasActive = (jobs || []).some((j) => j.status === 'queued' || j.status === 'running');
            if (hasActive && 'Notification' in window && Notification.permission === 'default') {
              await Notification.requestPermission();
            }
          } catch {
            /* ignore */
          }
        };
        req();
      }, 2000);
      return () => {
        cancelled = true;
        clearTimeout(t);
      };
    }

    check();
    // GRAPHICS-V8 (ข้อ 3): เก็บตัวถามไว้ให้ usePolling ด้านล่างเรียกทุก 4000 มิลลิวินาที
    // หยุดถามเมื่อหน้าต่างซ่อน (pauseWhenHidden) กลับมาแล้วถามต่อทันที — โค้ดถามเดิมไม่เปลี่ยน
    checkRef.current = check;
    return () => {
      cancelled = true;
      checkRef.current = async () => {};
    };
  }, [isHydrated, isAuthenticated, token, granted]);

  // GRAPHICS-V8 (ข้อ 3): ถามงานเบื้องหลังทุก 4000 มิลลิวินาทีเหมือนเดิม แต่หยุดเมื่อหน้าต่างซ่อน
  usePolling(() => { void checkRef.current(); }, 4000, { pauseWhenHidden: true });

  if (!show) return null;

  return (
    <button
      onClick={() => router.push('/ai-agent', undefined, { scroll: false })}
      className="fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold border border-emerald-400/40"
      title={t('app.badge.tooltip', 'AI กำลังทำงานเบื้องหลัง — คลิกเพื่อดูสถานะ')}
    >
      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
      {t('app.badge.label', 'AI ทำงานเบื้องหลัง ({n})', { n: activeCount })}
    </button>
  );
}

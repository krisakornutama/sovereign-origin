"use client";
import { useEffect, useState, useCallback } from 'react';
import {
  initOfflineQueue,
  countQueued,
  currentQueueUserId,
  flushQueue,
  subscribeOfflineQueue,
} from '../lib/offlineQueue';

/**
 * สถานะ offline queue:
 * - initOfflineQueue() ติดตั้ง fetch interceptor (เก็บ request ตอนออฟไลน์)
 * - queuedCount: จำนวน action ที่ค้างอยู่ (อัปเดตสดจาก IndexedDB)
 * - isOnline: สถานะ navigator.onLine
 * - syncNow(): ส่งคิวทั้งหมดทันที (กด badge ได้)
 */
export function useOfflineSync() {
  const [queuedCount, setQueuedCount] = useState(0);
  // Hydration-safe: ค่าเริ่มต้นต้องตรงกับ SSR เสมอ (false → badge "ออฟไลน์")
  // เดิม `typeof navigator === 'undefined' ? true : navigator.onLine`
  // บน Node SSR มี navigator แต่ onLine === undefined → false
  // ใน browser onLine === true → "ออนไลน์" → React #425 บนหน้าที่ไม่มี
  // !isHydrated gate (/healing /changelog /mbti) — ค่าจริงอ่านหลัง mount ใน effect ด้านล่าง
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    initOfflineQueue();
    countQueued(currentQueueUserId()).then(setQueuedCount);

    const unsub = subscribeOfflineQueue(setQueuedCount);
    const onOnline = () => {
      setIsOnline(true);
      flushQueue().catch(console.error);
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const syncNow = useCallback(async (): Promise<number> => {
    const flushed = await flushQueue();
    setQueuedCount(await countQueued(currentQueueUserId()));
    return flushed;
  }, []);

  return { queuedCount, isOnline, syncNow };
}

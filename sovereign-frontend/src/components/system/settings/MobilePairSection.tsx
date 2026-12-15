"use client";
// MOBILE-PAIR-001 — "Connect phone": show a 5-minute QR code that pairs the
// sovereign-mobile app to this server. QR text: sovereign-pair:1|<server>|<code>
import { useEffect, useRef, useState } from 'react';
import { authFetch } from '../../../lib/apiFetch';
import { getApiUrl } from '../../../lib/config';
import { useLanguageStore } from '../../../stores/useLanguageStore';
import Icon from '../../ui/Icon';

interface PairingCode {
  code: string;
  expires_at: string;
  expires_in: number;
  server_fingerprint?: string;
}

export default function MobilePairSection() {
  const t = useLanguageStore((s) => s.t);
  const [pairing, setPairing] = useState<PairingCode | null>(null);
  const [server, setServer] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [left, setLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setServer(window.location.origin);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const startCountdown = (expiresAt: string) => {
    if (timer.current) clearInterval(timer.current);
    const tick = () => {
      const remaining = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining <= 0 && timer.current) clearInterval(timer.current);
    };
    tick();
    timer.current = setInterval(tick, 1000);
  };

  const createCode = async () => {
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await authFetch(`${getApiUrl()}/api/mobile/pairing-code`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as any).error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as PairingCode;
      setPairing(data);
      startCountdown(data.expires_at);
    } catch (e: any) {
      setErr(e?.message || 'Failed to create pairing code');
    } finally {
      setBusy(false);
    }
  };

  const payload = pairing ? `sovereign-pair:1|${server}|${pairing.code}` : '';
  const qrSrc = payload
    ? `${getApiUrl()}/api/util/qr?text=${encodeURIComponent(payload)}&size=280`
    : '';

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(payload);
      setMsg(t('settings.mobile.copied', 'คัดลอกแล้ว'));
    } catch {
      setErr(t('settings.mobile.copyFail', 'คัดลอกไม่สำเร็จ'));
    }
  };

  return (
    <section className="panel panel-glow p-5 space-y-4">
      <h2 className="text-sm font-semibold text-gray-200 glow-text flex items-center gap-2">
        <Icon name="package" size={14} />
        {t('settings.mobile.title', 'เชื่อมต่อโทรศัพท์ (Sovereign Mobile)')}
      </h2>
      <p className="text-xs text-gray-500">
        {t(
          'settings.mobile.desc',
          'สร้าง QR แล้วสแกนด้วยแอป Sovereign Mobile (แอป → Login → Pair with QR) รหัสใช้ได้ 5 นาทีและผูกกับบัญชีนี้เท่านั้น',
        )}
      </p>
      <div className="text-xs text-gray-400">
        {t('settings.mobile.server', 'เซิร์ฟเวอร์')}: <span className="font-mono text-gray-300">{server}</span>
      </div>
      {pairing?.server_fingerprint && (
        <div className="text-xs text-gray-500 font-mono">
          {t('settings.mobile.fingerprint', 'Server fingerprint')}: {pairing.server_fingerprint}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button onClick={createCode} disabled={busy} className="btn-primary">
          <Icon name="grid" size={14} />
          {busy
            ? t('settings.mobile.creating', 'กำลังสร้าง...')
            : pairing
              ? t('settings.mobile.refresh', 'สร้างรหัสใหม่')
              : t('settings.mobile.create', 'สร้าง QR จับคู่โทรศัพท์')}
        </button>
        {pairing && left > 0 && (
          <>
            <span className="text-xs text-emerald-400">
              {t('settings.mobile.valid', 'ใช้ได้อีก')} {left}s
            </span>
            <button onClick={copyPayload} className="btn-secondary text-xs">
              {t('settings.mobile.copy', 'คัดลอกข้อความ QR')}
            </button>
          </>
        )}
      </div>

      {pairing && left > 0 && qrSrc && (
        <div className="flex flex-col sm:flex-row gap-4 items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrSrc}
            alt="Sovereign Mobile pairing QR"
            width={220}
            height={220}
            className="rounded-xl bg-white p-2"
          />
          <div className="text-xs text-gray-500 break-all font-mono max-w-md">{payload}</div>
        </div>
      )}
      {pairing && left === 0 && (
        <div className="text-xs text-amber-400">
          {t('settings.mobile.expired', 'รหัสหมดอายุแล้ว — กด "สร้างรหัสใหม่"')}
        </div>
      )}
      {msg && <div className="text-xs text-emerald-400">{msg}</div>}
      {err && <div className="text-xs text-rose-400">{err}</div>}
    </section>
  );
}

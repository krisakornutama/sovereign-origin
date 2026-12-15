"use client";
// ─────────────────────────────────────────────────────────────
//  /download — Sovereign Mobile (Android) download page
//  MOBILE-SHIP-001: หน้าเผยแพร่ APK คู่กับ Sovereign Origin
//  - APK วางที่ sovereign-frontend/public/downloads/sovereign-mobile.apk
//    หรือกำหนด NEXT_PUBLIC_APK_URL ถ้าโฮสต์ที่อื่น
//  - ค่าเวอร์ชัน/ขนาด/sha256 ต้องแก้คู่กับ tools/mobile-release.json (ดู docs/mobile-client.md)
// ─────────────────────────────────────────────────────────────
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Sidebar from '../components/layout/Sidebar';
import PageHeader from '../components/ui/PageHeader';
import Icon from '../components/ui/Icon';
import { getApiUrl } from '../lib/config';
import { useLanguageStore } from '../stores/useLanguageStore';

const APK_URL = process.env.NEXT_PUBLIC_APK_URL || '/downloads/sovereign-mobile.apk';
const RELEASE = {
  version: '0.1.0',
  sizeLabel: '69.9 MB',
  sha256: '1444e6e77900501d8241269e559fd8970e2202fe54e2bde9b15aeb418fea1539',
  minAndroid: '7.0 (API 24)',
  notes: [
    'Dashboard, Alerts, Devices + relay switch, Telemetry, Crisis mode',
    'Tools: QR scan, photo, location, voice, reminders',
    'Pair with QR from Settings → Connect phone (uses a 5-minute code)',
  ],
};

const FEATURES = [
  { icon: 'bell', title: 'Pager', body: 'Get alerts and approve decisions from your phone.' },
  { icon: 'relay', title: 'Remote', body: 'Check status and switch relays or crisis modes from anywhere.' },
  { icon: 'camera', title: 'Field sensor', body: 'Use the camera, mic and GPS: scan QR, take photos, read location.' },
  { icon: 'lock', title: 'Private', body: 'Talk only to your own Sovereign Origin server. No third-party cloud is required.' },
];

export default function DownloadPage() {
  const t = useLanguageStore((s) => s.t);
  const [downloadLink, setDownloadLink] = useState(APK_URL);
  const [qrSrc, setQrSrc] = useState('');

  useEffect(() => {
    const absolute = /^https?:\/\//.test(APK_URL) ? APK_URL : `${window.location.origin}${APK_URL}`;
    setDownloadLink(absolute);
    setQrSrc(`${getApiUrl()}/api/util/qr?text=${encodeURIComponent(absolute)}&size=220`);
  }, []);

  return (
    <div className="atmo-system min-h-screen bg-gray-950 text-gray-100 flex">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader
          eyebrow={t('download.eyebrow', 'Sovereign Origin')}
          title="Sovereign Mobile"
          icon={<Icon name="download" size={18} />}
          subtitle={t('download.subtitle', 'แอปมือถือสำหรับ Android — ภาคสนามและเครื่องเรียกตัวของ Sovereign Origin')}
          actions={<Link href="/settings" scroll={false} className="text-sm text-sky-400 hover:underline">Settings</Link>}
        />
        <main className="p-6 space-y-6 max-w-4xl">
          <section className="panel panel-glow p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <a href={downloadLink} className="btn-primary" download>
                <Icon name="download" size={16} />
                {t('download.button', 'ดาวน์โหลด APK')}
              </a>
              <span className="text-xs text-gray-400">
                v{RELEASE.version} · {RELEASE.sizeLabel} · Android {RELEASE.minAndroid}
              </span>
            </div>
            {qrSrc && (
              <div className="flex flex-col sm:flex-row items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrSrc} alt="Download QR" width={180} height={180} className="rounded-xl bg-white p-2" />
                <p className="text-xs text-gray-500 max-w-sm">
                  {t('download.qrHint', 'สแกน QR ด้วยกล้องโทรศัพท์เพื่อเปิดลิงก์ดาวน์โหลด')}
                </p>
              </div>
            )}
            <div className="text-[11px] text-gray-500 font-mono break-all">SHA-256: {RELEASE.sha256}</div>
          </section>

          <section className="panel p-5 space-y-4">
            <h2 className="text-sm font-semibold text-gray-200">{t('download.installTitle', 'วิธีติดตั้ง')}</h2>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-gray-300">
              <li>{t('download.step1', 'เปิดลิงก์บนโทรศัพท์ Android แล้วดาวน์โหลดไฟล์ APK')}</li>
              <li>{t('download.step2', 'อนุญาตให้ติดตั้งจากแหล่งที่ไม่รู้จัก (Unknown sources) เมื่อเครื่องถาม')}</li>
              <li>{t('download.step3', 'เปิดแอป แล้วสแกน QR จับคู่จาก Settings → Connect phone บนเว็บ Sovereign Origin')}</li>
            </ol>
            <p className="text-xs text-gray-500">
              {t('download.policy', 'การใช้งานเป็นไปตาม')}{' '}
              <Link href="/privacy" className="text-sky-400 hover:underline">{t('download.privacyLink', 'นโยบายความเป็นส่วนตัว')}</Link>
            </p>
          </section>

          <section className="grid sm:grid-cols-2 gap-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="panel p-4 space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-200">
                  <Icon name={f.icon} size={16} />
                  {f.title}
                </div>
                <p className="text-xs text-gray-500">{f.body}</p>
              </div>
            ))}
          </section>

          <section className="panel p-5 space-y-2">
            <h2 className="text-sm font-semibold text-gray-200">{t('download.notesTitle', 'มีอะไรในเวอร์ชันนี้')}</h2>
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-300">
              {RELEASE.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </section>
        </main>
      </div>
    </div>
  );
}

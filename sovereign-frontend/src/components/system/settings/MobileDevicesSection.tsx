"use client";
import { useEffect, useState } from 'react';
import { authFetch } from '../../../lib/apiFetch';
import { getApiUrl } from '../../../lib/config';
import { useLanguageStore } from '../../../stores/useLanguageStore';
import Icon from '../../ui/Icon';

interface Device {
  id: string;
  device_id: string | null;
  label: string | null;
  revoked_at: string | null;
  created_at: string;
  last_seen: string | null;
}

export default function MobileDevicesSection() {
  const t = useLanguageStore((s) => s.t);
  const [devices, setDevices] = useState<Device[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await authFetch(`${getApiUrl()}/api/mobile/devices`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      setDevices(body.devices || []);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load devices');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const revokeOne = async (id: string) => {
    if (!confirm(t('settings.mobileDevices.confirmOne', 'Revoke this device?'))) return;
    setBusy(true);
    try {
      const res = await authFetch(`${getApiUrl()}/api/mobile/devices/${id}/revoke`, { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const revokeAll = async () => {
    if (!confirm(t('settings.mobileDevices.confirmAll', 'Revoke all paired phones?'))) return;
    setBusy(true);
    try {
      const res = await authFetch(`${getApiUrl()}/api/mobile/revoke`, { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-glow p-5 space-y-4">
      <h2 className="text-sm font-semibold text-gray-200 glow-text flex items-center gap-2">
        <Icon name="settings" size={14} />
        {t('settings.mobileDevices.title', 'โทรศัพท์ที่จับคู่ (Paired phones)')}
      </h2>
      {err && <div className="text-xs text-rose-400">{err}</div>}
      {busy && <div className="text-xs text-gray-500">{t('settings.mobileDevices.loading', 'กำลังโหลด...')}</div>}
      {devices.length === 0 && !busy && (
        <div className="text-xs text-gray-500">{t('settings.mobileDevices.empty', 'ยังไม่มีโทรศัพท์ที่จับคู่')}</div>
      )}
      {devices.length > 0 && (
        <>
          <ul className="space-y-2">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between text-xs border border-gray-800 rounded-lg p-2">
                <div>
                  <div className="font-mono text-gray-300">{d.label || d.device_id || d.id.slice(0, 8)}</div>
                  <div className="text-gray-500">
                    {t('settings.mobileDevices.paired', 'จับคู่เมื่อ')} {new Date(d.created_at).toLocaleString()}
                    {d.revoked_at ? ` · ${t('settings.mobileDevices.revoked', 'ถูกเพิกถอน')}` : ''}
                  </div>
                </div>
                {!d.revoked_at && (
                  <button onClick={() => revokeOne(d.id)} className="btn-secondary text-xs">
                    {t('settings.mobileDevices.revoke', 'เพิกถอน')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button onClick={revokeAll} className="btn-secondary text-xs">
            {t('settings.mobileDevices.revokeAll', 'เพิกถอนทั้งหมด')}
          </button>
        </>
      )}
    </section>
  );
}

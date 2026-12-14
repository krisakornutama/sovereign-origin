import { useEffect, useState } from 'react';
import Sidebar from '../components/layout/Sidebar';
import { useAuthStore } from '../stores/useAuthStore';
import { useLanguageStore } from '../stores/useLanguageStore';
import { authFetch } from '../lib/apiFetch';

interface Connection {
  id: string;
  platform: string;
  shopId: string;
  shopName: string | null;
  status: string;
  hasToken: boolean;
  createdAt: string;
}

interface EventRow {
  id: string;
  platform: string;
  eventType: string;
  createdAt: string;
}

interface Conversation {
  id: string;
  platform: string;
  conversationId: string;
  buyerName: string | null;
  lastMessageAt: string | null;
  shopName: string | null;
}

interface Message {
  id: string;
  sender: string;
  content: string;
  createdAt: string;
}

export default function MarketplacePage() {
  const { user, isAuthenticated, isHydrated } = useAuthStore();
  const t = useLanguageStore((s) => s.t);

  const [connections, setConnections] = useState<Connection[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({ platform: 'shopee', shopId: '', shopName: '', accessToken: '' });

  const load = async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    try {
      const [cRes, eRes, vRes] = await Promise.all([
        authFetch('/api/marketplace/connections'),
        authFetch('/api/marketplace/events'),
        authFetch('/api/marketplace/conversations'),
      ]);
      if (cRes.ok) {
        const d = await cRes.json();
        setConnections(d.connections || []);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        setEvents(d.events || []);
      }
      if (vRes.ok) {
        const d = await vRes.json();
        setConversations(d.conversations || []);
      }
    } catch (e: any) {
      setError(e?.message || 'load failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isHydrated && isAuthenticated) load();
  }, [isHydrated, isAuthenticated]);

  const loadMessages = async (id: string) => {
    setSelectedConv(id);
    setMessages([]);
    try {
      const res = await authFetch(`/api/marketplace/conversations/${id}/messages`);
      if (res.ok) {
        const d = await res.json();
        setMessages(d.messages || []);
      }
    } catch {
      // ignore
    }
  };

  const addConnection = async () => {
    if (!form.shopId) return;
    setError('');
    try {
      const res = await authFetch('/api/marketplace/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: form.platform,
          shopId: form.shopId,
          shopName: form.shopName || null,
          accessToken: form.accessToken || null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || 'create failed');
        return;
      }
      setForm({ platform: 'shopee', shopId: '', shopName: '', accessToken: '' });
      load();
    } catch (e: any) {
      setError(e?.message || 'create failed');
    }
  };

  const removeConnection = async (id: string) => {
    try {
      await authFetch(`/api/marketplace/connections/${id}`, { method: 'DELETE' });
      load();
    } catch {
      // ignore
    }
  };

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-gray-950 p-4">
        <p className="text-white">{t('common.loading', 'กำลังโหลด...')}</p>
      </div>
    );
  }
  if (!isAuthenticated || !user) {
    return <div className="text-white p-8">{t('marketplace.unauthorized', 'Unauthorized')}</div>;
  }

  return (
    <div className="flex min-h-screen bg-gray-950">
      <Sidebar />
      <main className="flex-1 p-4 lg:p-6 max-w-7xl mx-auto w-full">
        <h1 className="text-2xl font-bold text-white mb-4">{t('marketplace.title', 'Marketplace (Shopee/Lazada)')}</h1>
        {error && <div className="text-red-400 mb-3">{error}</div>}

        <section className="mb-6">
          <h2 className="text-lg font-semibold text-white mb-2">{t('marketplace.connections', 'การเชื่อมต่อร้าน')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mb-3">
            <select
              value={form.platform}
              onChange={(e) => setForm({ ...form, platform: e.target.value })}
              className="bg-gray-800 text-white px-2 py-1 rounded"
            >
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
            </select>
            <input
              placeholder={t('marketplace.shopId', 'shop_id')}
              value={form.shopId}
              onChange={(e) => setForm({ ...form, shopId: e.target.value })}
              className="bg-gray-800 text-white px-2 py-1 rounded"
            />
            <input
              placeholder={t('marketplace.shopName', 'ชื่อร้าน')}
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="bg-gray-800 text-white px-2 py-1 rounded"
            />
            <input
              placeholder={t('marketplace.accessToken', 'access token (วางเอง)')}
              value={form.accessToken}
              onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
              className="bg-gray-800 text-white px-2 py-1 rounded"
            />
          </div>
          <button
            onClick={addConnection}
            className="bg-blue-600 text-white px-3 py-1 rounded"
          >
            {t('marketplace.addConnection', 'เพิ่มการเชื่อมต่อ')}
          </button>

          <ul className="mt-3 space-y-1">
            {connections.map((c) => (
              <li key={c.id} className="flex items-center justify-between bg-gray-800 px-3 py-2 rounded">
                <span className="text-white">
                  {c.platform} · {c.shopName || c.shopId} · {c.status} {c.hasToken ? '✓' : ''}
                </span>
                <button onClick={() => removeConnection(c.id)} className="text-red-400 text-sm">
                  {t('common.delete', 'ลบ')}
                </button>
              </li>
            ))}
            {connections.length === 0 && (
              <li className="text-gray-400 text-sm">{t('marketplace.noConnections', 'ยังไม่มีการเชื่อมต่อ')}</li>
            )}
          </ul>
        </section>

        <section className="mb-6">
          <h2 className="text-lg font-semibold text-white mb-2">{t('marketplace.events', 'เหตุการณ์ล่าสุด')}</h2>
          <ul className="space-y-1">
            {events.map((e) => (
              <li key={e.id} className="bg-gray-800 px-3 py-2 rounded text-sm text-gray-200">
                {e.platform} · {e.eventType} · {e.createdAt}
              </li>
            ))}
            {events.length === 0 && (
              <li className="text-gray-400 text-sm">{t('marketplace.noEvents', 'ยังไม่มีเหตุการณ์')}</li>
            )}
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">{t('marketplace.conversations', 'บทสนทนาลูกค้า')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ul className="space-y-1">
              {conversations.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => loadMessages(c.id)}
                    className={`w-full text-left px-3 py-2 rounded ${selectedConv === c.id ? 'bg-blue-700' : 'bg-gray-800'}`}
                  >
                    <span className="text-white text-sm">{c.platform} · {c.buyerName || c.conversationId}</span>
                    {c.lastMessageAt && <div className="text-gray-400 text-xs">{c.lastMessageAt}</div>}
                  </button>
                </li>
              ))}
              {conversations.length === 0 && (
                <li className="text-gray-400 text-sm">{t('marketplace.noConversations', 'ยังไม่มีบทสนทนา')}</li>
              )}
            </ul>
            <div className="bg-gray-800 rounded p-3 min-h-[200px]">
              {messages.map((m) => (
                <div key={m.id} className="mb-2">
                  <span className={`text-xs font-semibold ${m.sender === 'buyer' ? 'text-yellow-300' : 'text-blue-300'}`}>
                    {m.sender}
                  </span>
                  <span className="text-gray-400 text-xs ml-2">{m.createdAt}</span>
                  <div className="text-white text-sm">{m.content}</div>
                </div>
              ))}
              {selectedConv && messages.length === 0 && (
                <div className="text-gray-400 text-sm">{t('marketplace.noMessages', 'ไม่มีข้อความ')}</div>
              )}
            </div>
          </div>
        </section>

        {loading && <p className="text-gray-400 text-sm mt-3">{t('common.loading', 'กำลังโหลด...')}</p>}
      </main>
    </div>
  );
}

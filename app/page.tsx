'use client';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useState, useEffect, useCallback, useRef } from 'react';
import { DishCard, DishCardData } from '@/components/DishCard';
import { LiveOrderCard } from '@/components/LiveOrderCard';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = ['veg', 'jain', 'nonveg', 'eggetarian'];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'tree_nut', 'egg', 'shellfish'];
const STATUS_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const QUICK_PROMPTS = [
  { label: 'Spicy under ₹300', prompt: 'Order something spicy under ₹300 that arrives in 30 minutes' },
  { label: 'Sweet under ₹150', prompt: 'Recommend sweet dishes under ₹150' },
  { label: 'Surprise me', prompt: 'Surprise me with a top-rated dish in my budget' },
  { label: 'Show full menu', prompt: 'Show me the full menu of a top restaurant near me' },
];

const TOOL_LABELS: Record<string, string> = {
  recommend_dishes: 'Finding best dishes',
  search_restaurants: 'Searching restaurants',
  get_menu: 'Checking menu',
  add_to_cart: 'Adding to cart',
  view_cart: 'Checking cart',
  preview_order: 'Preparing preview',
  track_order: 'Tracking order',
  cancel_order: 'Cancelling order',
  clear_cart: 'Updating cart',
};

const BrandGlyph = () => (
  <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
    <path d="M7 17h18c0 5.5-4 9-9 9s-9-3.5-9-9z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M12 13c0-2 1.5-3 1.5-5M16 13c0-2.5 1.5-3.5 1.5-6M20 13c0-2 1.5-3 1.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
    <path d="M22.5 9.5c1.2.4 2 1.5 2 2.8-1.4-.1-2.4-.9-2.9-2.1.3-.3.6-.5.9-.7z" fill="currentColor" opacity="0.9" />
  </svg>
);
const IconMic = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" />
    <path d="M19 11a7 7 0 0 1-14 0M12 18v3m-4 0h8" />
  </svg>
);
const IconVoiceMode = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 11v2a9 9 0 0 0 18 0v-2" />
    <rect x="2" y="10" width="3" height="6" rx="1.5" />
    <rect x="19" y="10" width="3" height="6" rx="1.5" />
    <path d="M12 3v6" strokeLinecap="round" />
    <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
  </svg>
);
const IconSend = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
  </svg>
);
const IconCart = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" />
    <path d="M2 3h3l2.4 12.2a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22 7H6" />
  </svg>
);
const IconHistory = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" />
  </svg>
);
const IconUsers = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.8M16 3.1a4 4 0 0 1 0 7.8" />
  </svg>
);
const IconCheck = () => (
  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);
const IconBag = () => (
  <svg viewBox="0 0 64 64" className="w-16 h-16 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M18 22h28l-3 28H21l-3-28z" />
    <path d="M25 22c0-6 3-10 7-10s7 4 7 10" />
  </svg>
);

function cleanText(s: string) {
  if (!s) return '';
  return s.replace(/\*\*/g, '').replace(/\*/g, '');
}
function extractCandidatesFromParts(parts: any[]): DishCardData[] {
  const reversed = [...(parts || [])].reverse();
  for (const part of reversed) {
    const output = part.output || part.result || part.toolInvocation?.result;
    if (!output) continue;
    if (Array.isArray(output.candidates)) return output.candidates;
    if (Array.isArray(output.dishes)) return output.dishes.filter((d: any) => d.safe !== false);
  }
  return [];
}

export default function Home() {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState({
    city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] as string[],
    budget: 300, address: 'Koramangala', name: '', email: '',
  });
  const [isGuest, setIsGuest] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [orderResult, setOrderResult] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderStatus, setOrderStatus] = useState<string>('PLACED');
  const [liveOrder, setLiveOrder] = useState<{ orderId: string; status: string; etaMinutes: number; total?: number } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [input, setInput] = useState('');
  const [cart, setCart] = useState<{ items: any[]; total: number; restaurantId?: string | null } | null>(null);
  const [showProfilePop, setShowProfilePop] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [hinglish, setHinglish] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<'onboard' | 'login' | 'register' | 'guest'>('onboard');
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authName, setAuthName] = useState('');
  const [authAddress, setAuthAddress] = useState('');
  const [authCity, setAuthCity] = useState('Bengaluru');
  const [authDiet, setAuthDiet] = useState('veg');
  const [authBudget, setAuthBudget] = useState(300);
  const [authAllergens, setAuthAllergens] = useState<string[]>(['peanut']);
  const [busy, setBusy] = useState(false);
  const [ordersHistory, setOrdersHistory] = useState<any[]>([]);
  const [showOrderHistory, setShowOrderHistory] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState<DishCardData | null>(null);
  const [lastOrderSuggestion, setLastOrderSuggestion] = useState<any | null>(null);
  const [groupCode, setGroupCode] = useState<string | null>(null);
  const [showGroup, setShowGroup] = useState(false);
  const [mealBadge, setMealBadge] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const lastSpokenRef = useRef<string>('');
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const g = params.get('group');
    const savedG = localStorage.getItem('twiggy_group');
    if (g) { localStorage.setItem('twiggy_group', g.toUpperCase()); setGroupCode(g.toUpperCase()); }
    else if (savedG) setGroupCode(savedG);

    const savedToken = localStorage.getItem('twiggy_token');
    const savedGuest = localStorage.getItem('twiggy_guest') === '1';
    if (!savedToken) { setAuthMode('onboard'); setShowAuth(true); setReady(true); }
    else { setIsGuest(savedGuest); setUserId(savedToken); setReady(true); }
  }, []);

  const getGroupCode = () => (typeof window !== 'undefined' ? localStorage.getItem('twiggy_group') : null);

  useEffect(() => {
    const run = async () => {
      if (!userId) return;
      const p = await fetch('/api/profile', { headers: { Authorization: `Bearer ${userId}` } });
      if (p.ok) {
        const u = await p.json();
        setProfile((prev) => ({
          ...prev, city: u.city ?? prev.city, diet: u.diet ?? prev.diet,
          allergens: u.allergens ?? prev.allergens, budget: u.budget ?? prev.budget,
          address: u.address ?? prev.address, name: u.name ?? prev.name, email: u.email ?? prev.email,
        }));
      }
      const oh = await fetch('/api/orders', { headers: { Authorization: `Bearer ${userId}` } });
      if (oh.ok) { const list = await oh.json(); setOrdersHistory(list); if (list.length > 0) setLastOrderSuggestion(list[0]); }
    };
    run();
  }, [userId]);

  useEffect(() => {
    const run = async () => {
      if (!profile.city) return;
      try {
        const res = await fetch(`/api/context?city=${encodeURIComponent(profile.city)}`);
        if (res.ok) {
          const data = await res.json();
          setMealBadge(data.badge ?? null);
        }
      } catch {}
    };
    run();
  }, [profile.city]);

  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
      headers: (): Record<string, string> => {
        const tok = typeof window !== 'undefined' ? localStorage.getItem('twiggy_token') || userId : userId;
        return tok ? { Authorization: `Bearer ${tok}` } : {};
      },
      body: () => ({ userId, hinglish, lastOrderId: orderId, groupCode: getGroupCode() }),
    }),
  });

  const mcpHeaders = useCallback(() => {
    const h: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${userId}` };
    const g = getGroupCode();
    if (g) h['x-group-code'] = g;
    return h;
  }, [userId]);

  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = hinglish ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setInput(transcript);
      if (userId && transcript.trim()) {
        sendMessage({ role: 'user', parts: [{ type: 'text', text: transcript }] });
        setInput('');
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    try { rec.start(); setListening(true); } catch {}
  }, [hinglish, userId, sendMessage]);

  useEffect(() => {
    if (status !== 'ready') return;
    const lastAssistant = [...messages].reverse().find((m: any) => m.role === 'assistant') as any;
    if (!lastAssistant) return;
    const texts = (lastAssistant.parts || []).filter((p: any) => p.type === 'text' && p.text).map((p: any) => cleanText(p.text));
    const full = texts.join(' ').trim();
    if (full && (ttsEnabled || voiceMode) && full !== lastSpokenRef.current && typeof window !== 'undefined' && window.speechSynthesis) {
      lastSpokenRef.current = full;
      const u = new SpeechSynthesisUtterance(full);
      u.lang = hinglish ? 'hi-IN' : 'en-IN';
      u.onstart = () => setSpeaking(true);
      u.onend = () => {
        setSpeaking(false);
        if (voiceMode) setTimeout(() => { if (voiceMode) startListening(); }, 400);
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } else if (voiceMode && full && !ttsEnabled) {
      setTimeout(() => { if (voiceMode) startListening(); }, 400);
    }
  }, [status, messages, ttsEnabled, voiceMode, hinglish, startListening]);

  const refreshCart = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch('/mcp', {
        method: 'POST', headers: mcpHeaders(),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'view_cart', arguments: {} } }),
      });
      const j = await res.json(); const txt = j?.result?.content?.[0]?.text;
      if (txt) setCart(JSON.parse(txt));
    } catch {}
  }, [userId, mcpHeaders]);

  useEffect(() => { if (status === 'ready') refreshCart(); }, [status, refreshCart]);

  // SSE tracking — close on CANCELLED/DELIVERED to prevent reconnect spam
  useEffect(() => {
    if (!orderId || !userId) return;
    const es = new EventSource(`/api/orders/${orderId}/stream?token=${encodeURIComponent(userId)}`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.error) return;
        setOrderStatus(data.status);
        if (data.status === 'CANCELLED') setOrderResult(null);
        setLiveOrder({ orderId: data.orderId ?? orderId, status: data.status, etaMinutes: data.etaMinutes ?? 0, total: data.total });
        if (data.status === 'CANCELLED' || data.status === 'DELIVERED') {
          es.close();
        }
      } catch {}
    };
    return () => es.close();
  }, [orderId, userId]);

  const loadOrders = useCallback(async () => {
    if (!userId) return;
    const oh = await fetch('/api/orders', { headers: { Authorization: `Bearer ${userId}` } });
    if (oh.ok) { const list = await oh.json(); setOrdersHistory(list); if (list.length > 0) setLastOrderSuggestion(list[0]); }
  }, [userId]);

  const saveProfile = async (updates: Partial<typeof profile>) => {
    const merged = { ...profile, ...updates }; setProfile(merged);
    if (!userId) return;
    await fetch('/api/profile', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userId}` },
      body: JSON.stringify({ city: merged.city, diet: merged.diet, allergens: merged.allergens, budget: merged.budget, name: merged.name, address: merged.address }),
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !userId) return;
    sendMessage({ role: 'user', parts: [{ type: 'text', text: input }] });
    setInput('');
  };

  const previewOrderDirect = useCallback(async () => {
    if (!userId) return;
    const res = await fetch('/mcp', {
      method: 'POST', headers: mcpHeaders(),
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'preview_order', arguments: {} } }),
    });
    const j = await res.json(); const txt = j?.result?.content?.[0]?.text;
    if (txt) {
      const parsed = JSON.parse(txt);
      if (parsed.confirmation_id) { setPendingConfirmation(parsed.confirmation_id); setNotice(null); }
      else if (parsed.error) { setPendingConfirmation(null); setNotice(parsed.error.message || JSON.stringify(parsed.error)); }
    }
  }, [userId, mcpHeaders]);

  // If chat tool changed cart, invalidate stale confirmation and auto re-preview
  useEffect(() => {
    if (status !== 'ready') return;
    const lastAssistant = [...messages].reverse().find((m: any) => m.role === 'assistant') as any;
    if (!lastAssistant) return;
    const parts = lastAssistant.parts || [];
    const cartChanged = parts.some((p: any) => {
      const name = p.toolName || p.toolInvocation?.toolName || p.type?.replace(/^tool-/, '');
      const out = p.output || p.result || p.toolInvocation?.result;
      return (name === 'add_to_cart' || name === 'clear_cart') && out && !out.error;
    });
    if (cartChanged) {
      setPendingConfirmation(null);
      previewOrderDirect();
    }
  }, [status, messages, previewOrderDirect]);

  const addDishConfirmed = async (dish: DishCardData) => {
    if (!userId || busy) return; setBusy(true);
    try {
      const res = await fetch('/mcp', {
        method: 'POST', headers: mcpHeaders(),
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'add_to_cart', arguments: { dishId: dish.id, qty: 1 } } }),
      });
      const j = await res.json(); const txt = j?.result?.content?.[0]?.text; const parsed = txt ? JSON.parse(txt) : null;
      if (parsed?.error) { setNotice(parsed.error.message || parsed.error.code); return; }
      setPendingConfirmation(null); await refreshCart(); await previewOrderDirect();
    } finally { setBusy(false); }
  };

  const addDishDirectly = async (dish: DishCardData) => {
    if (!userId || busy) return;
    const cartItems = cart?.items ?? [];
    if (cartItems.length > 0 && cart?.restaurantId && cart.restaurantId !== dish.restaurantId) { setConfirmReplace(dish); return; }
    await addDishConfirmed(dish);
  };

  const replaceCartWithDish = async () => {
    if (!confirmReplace || !userId) return; const dish = confirmReplace; setConfirmReplace(null);
    await fetch('/api/cart/clear', { method: 'POST', headers: mcpHeaders() });
    setPendingConfirmation(null); setCart({ items: [], total: 0, restaurantId: null });
    await addDishConfirmed(dish);
  };

  const clearCart = async () => {
    if (!userId) return;
    await fetch('/api/cart/clear', { method: 'POST', headers: mcpHeaders() });
    setPendingConfirmation(null); setCart({ items: [], total: 0, restaurantId: null }); setNotice(null);
  };

  const confirmOrder = async () => {
    if (!pendingConfirmation || !userId || confirming) return; setConfirming(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userId}`,
      };
      const g = typeof window !== 'undefined' ? localStorage.getItem('twiggy_group') : null;
      if (g) headers['x-group-code'] = g;
      const res = await fetch('/api/chat/confirm', { method: 'POST', headers, body: JSON.stringify({ confirmation_id: pendingConfirmation, userId }) });
      const data = await res.json();
      if (data.orderId) {
        setOrderResult(`Order placed! ID: ${data.orderId} — Total ₹${data.total}`);
        setLiveOrder(null); setOrderId(data.orderId); setOrderStatus('PLACED');
        setPendingConfirmation(null); setCart({ items: [], total: 0, restaurantId: null });
        await loadOrders();
      } else {
        setPendingConfirmation(null); setNotice(`Confirm failed: ${data.error || 'Please preview again'}`);
        await previewOrderDirect();
      }
    } finally { setConfirming(false); }
  };

  const cancelLiveOrder = async () => {
    if (!liveOrder || !userId || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch('/mcp', {
        method: 'POST', headers: mcpHeaders(),
        body: JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'cancel_order', arguments: { orderId: liveOrder.orderId } } }),
      });
      const j = await res.json(); const txt = j?.result?.content?.[0]?.text; const parsed = txt ? JSON.parse(txt) : null;
      if (parsed?.error) { setNotice(parsed.error.message || parsed.error.code); return; }
      setOrderStatus('CANCELLED'); setOrderResult(null);
      setLiveOrder((prev) => (prev ? { ...prev, status: 'CANCELLED', etaMinutes: 0 } : prev));
    } finally { setCancelling(false); }
  };

  const reorderFromHistory = async (order: any) => {
    if (!userId || reordering) return; setReordering(true);
    try {
      await fetch('/api/cart/clear', { method: 'POST', headers: mcpHeaders() });
      setPendingConfirmation(null);
      const items = Array.isArray(order.items) ? order.items : [];
      if (items.length === 0) { alert('No saved dish details to reorder.'); return; }
      let added = 0;
      for (const it of items) {
        if (!it.dishId) continue;
        const res = await fetch('/mcp', {
          method: 'POST', headers: mcpHeaders(),
          body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'add_to_cart', arguments: { dishId: it.dishId, qty: it.qty || 1 } } }),
        });
        const j = await res.json(); const txt = j?.result?.content?.[0]?.text; const parsed = txt ? JSON.parse(txt) : null;
        if (parsed?.error) { setNotice(`Could not re-add ${it.name || it.dishId}: ${parsed.error.message || parsed.error.code}`); return; }
        added++;
      }
      if (added > 0) { await refreshCart(); await previewOrderDirect(); setShowOrderHistory(false); }
    } finally { setReordering(false); }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const body = authMode === 'login'
      ? { email: authEmail, password: authPass }
      : { email: authEmail, password: authPass, name: authName, address: authAddress, city: authCity, diet: authDiet, allergens: authAllergens, budget: authBudget };
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.token) {
      setUserId(data.token); localStorage.setItem('twiggy_token', data.token); localStorage.removeItem('twiggy_guest'); setIsGuest(false);
      if (data.user) setProfile((prev) => ({ ...prev, ...data.user }));
      setShowAuth(false); loadOrders();
    } else setNotice(data.error || 'Auth failed');
  };

  const continueAsGuest = async () => {
    const res = await fetch('/api/eval/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: authDiet, allergens: authAllergens, city: authCity, budget: authBudget }),
    });
    const data = await res.json();
    if (data.token) {
      setUserId(data.token); localStorage.setItem('twiggy_token', data.token); localStorage.setItem('twiggy_guest', '1'); setIsGuest(true);
      setProfile((prev) => ({ ...prev, city: authCity, diet: authDiet, allergens: authAllergens, budget: authBudget }));
      setShowAuth(false);
    }
  };

  const toggleVoiceMode = () => {
    const next = !voiceMode;
    setVoiceMode(next);
    if (next) {
      setTtsEnabled(true);
      if (!speaking && !listening) startListening();
    } else {
      try { recognitionRef.current?.stop(); } catch {}
      try { window.speechSynthesis?.cancel(); } catch {}
      setSpeaking(false);
      setListening(false);
    }
  };

  const createGroup = async () => {
    if (!userId) return;
    const res = await fetch('/api/group', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userId}` }, body: JSON.stringify({}) });
    const data = await res.json();
    if (data.code) { localStorage.setItem('twiggy_group', data.code); setGroupCode(data.code); await refreshCart(); }
    setShowGroup(true);
  };

  const leaveGroup = async () => {
    localStorage.removeItem('twiggy_group'); setGroupCode(null); setShowGroup(false); setNotice(null); await refreshCart();
  };

  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700">Loading Twiggy…</div>;

  const cartItems = cart?.items ?? [];
  const cartTotal = cart?.total ?? 0;
  const taxes = cartItems.length > 0 ? 18 : 0;
  const grandTotal = cartTotal + (cartItems.length > 0 ? taxes : 0);
  const saved = Math.max(0, profile.budget - cartTotal);
  const inCartIds = new Set(cartItems.map((i: any) => i.dishId));
  const currentStepIdx = STATUS_STEPS.indexOf(orderStatus);
  const displayName = isGuest ? 'Guest' : (profile.name || profile.email || 'Profile');
  const isCancelled = liveOrder?.status === 'CANCELLED' || orderStatus === 'CANCELLED';

  return (
    <div className="min-h-screen bg-[radial-gradient(120%_120%_at_0%_0%,#fff7ed_0%,#f8fafc_45%,#eef2ff_100%)] text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-200/70 px-4 py-3 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-400 flex items-center justify-center text-white shadow-lg shadow-orange-500/30">
            <BrandGlyph />
          </div>
          <div className="leading-tight">
            <div className="font-extrabold text-slate-900 text-base tracking-tight">Twiggy</div>
            <div className="text-[10px] text-slate-500">Genie Food Concierge</div>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2">
          <select value={profile.city} onChange={(e) => saveProfile({ city: e.target.value })} className="border border-slate-200 rounded-full px-3 py-1.5 bg-white/80 font-medium shadow-sm hover:bg-white">
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={profile.diet} onChange={(e) => saveProfile({ diet: e.target.value })} className="border border-emerald-200 rounded-full px-3 py-1.5 bg-emerald-50 text-emerald-700 font-medium shadow-sm">
            {DIETS.map((d) => <option key={d}>{d}</option>)}
          </select>
          <button onClick={() => setShowProfilePop(!showProfilePop)} className="border border-amber-200 rounded-full px-3 py-1.5 bg-amber-50 text-amber-800 font-medium shadow-sm flex items-center gap-1">
            {profile.allergens.length ? `No ${profile.allergens.join(', ')}` : 'No allergens'} · ₹{profile.budget}
            <span className="text-[10px]">▾</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => { setShowOrderHistory(true); loadOrders(); }} className="border border-slate-200 rounded-full px-3 py-1.5 bg-white/80 font-medium shadow-sm flex items-center gap-1.5">
            <IconHistory /> History
          </button>
          <button onClick={createGroup} className="border border-slate-200 rounded-full px-3 py-1.5 bg-white/80 font-medium shadow-sm flex items-center gap-1.5">
            <IconUsers /> Group
          </button>
          <button onClick={() => setShowAuth(true)} className="border border-slate-200 rounded-full px-3 py-1.5 bg-white/80 font-medium shadow-sm">
            {displayName}
          </button>
        </div>
      </header>

      {groupCode && (
        <div className="bg-amber-50/80 border-b border-amber-200 px-4 py-2 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold text-amber-900">Group Order Active: {groupCode}</span>
            <span className="text-amber-700 hidden sm:inline">Share link: {typeof window !== 'undefined' ? `${window.location.origin}/?group=${groupCode}` : ''}</span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/?group=${groupCode}`); setNotice('Group link copied'); }} className="bg-white border border-amber-300 text-amber-800 px-2 py-0.5 rounded-full font-semibold">Copy Link</button>
            <button onClick={leaveGroup} className="text-red-600 underline">Leave</button>
          </div>
        </div>
      )}

      {showProfilePop && (
        <div className="bg-white/95 border-b border-slate-200 p-3 text-xs flex flex-wrap gap-3 items-center">
          <div>
            <span className="font-semibold mr-1">Allergens:</span>
            {ALLERGENS.map((a) => (
              <label key={a} className="mr-2 inline-flex items-center gap-1">
                <input type="checkbox" checked={profile.allergens.includes(a)} onChange={(e) => {
                  const next = e.target.checked ? [...profile.allergens, a] : profile.allergens.filter((x) => x !== a);
                  saveProfile({ allergens: next });
                }} /> {a}
              </label>
            ))}
          </div>
          <div>
            <span className="font-semibold mr-1">Budget ₹:</span>
            <input type="number" value={profile.budget} onChange={(e) => { const v = Number(e.target.value); setProfile({ ...profile, budget: v }); saveProfile({ budget: v }); }} className="border rounded px-2 py-0.5 w-20" />
          </div>
          <div>
            <span className="font-semibold mr-1">Address:</span>
            <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} onBlur={(e) => saveProfile({ address: e.target.value })} className="border rounded px-2 py-0.5 w-44" />
          </div>
          <button onClick={() => { saveProfile({}); setShowProfilePop(false); }} className="bg-orange-500 text-white px-3 py-1 rounded-full font-semibold">Done</button>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-3 gap-4 p-4">
        <section className="lg:col-span-2 bg-white/95 rounded-3xl border border-slate-200 shadow-[0_12px_40px_-20px_rgba(0,0,0,0.15)] flex flex-col h-[78vh] overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-400 flex items-center justify-center text-white shadow-md">
              <BrandGlyph />
            </div>
            <div>
              <div className="font-bold text-sm flex items-center gap-1.5">
                Genie
                <span className="relative flex items-center gap-1 text-emerald-600 text-[11px] font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Online
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Twiggy&apos;s AI Food Concierge — find &amp; order safely</div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gradient-to-b from-white via-slate-50/40 to-white">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-orange-500 to-amber-400 flex items-center justify-center text-white shadow-xl shadow-orange-500/25 mb-4">
                  <BrandGlyph />
                </div>
                <h2 className="text-xl font-extrabold text-slate-900">What are you craving today?</h2>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">I&apos;m diet-safe, allergen-safe and show top picks under your budget.</p>
                {mealBadge && (
                  <div className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1 rounded-full">
                    <span>✨</span> {mealBadge}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-5 w-full max-w-md">
                  {QUICK_PROMPTS.map((q) => (
                    <button key={q.label} onClick={() => setInput(q.prompt)} className="text-xs bg-white border border-slate-200 hover:border-orange-300 hover:bg-orange-50 text-slate-700 px-3 py-2 rounded-xl transition text-left">
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m: any) => {
              const parts = m.parts || [];
              const textParts = parts.filter((p: any) => p.type === 'text' && p.text);
              const toolParts = parts.filter((p: any) => p.type?.startsWith('tool-') || p.type === 'tool-invocation');
              const cardCandidates = m.role === 'assistant' ? extractCandidatesFromParts(parts) : [];
              const addCartFacts = m.role === 'assistant'
                ? parts
                    .filter((p: any) => (p.toolName || p.toolInvocation?.toolName || p.type?.replace(/^tool-/, '')) === 'add_to_cart')
                    .map((p: any) => p.output || p.result || p.toolInvocation?.result)
                    .filter((o: any) => o && !o.error)
                : [];

              return (
                <div key={m.id} className="space-y-2.5">
                  {m.role === 'user' ? (
                    <div className="flex justify-end">
                      <div className="bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-2xl rounded-tr-md px-4 py-2.5 text-sm max-w-md shadow-md shadow-orange-500/20">
                        {textParts.map((p: any) => cleanText(p.text)).join('')}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-3 items-start">
                      <div className="w-8 h-8 rounded-xl bg-orange-100 border border-orange-200 flex items-center justify-center text-orange-600 shrink-0 mt-0.5">
                        <BrandGlyph />
                      </div>
                      <div className="flex-1 space-y-2">
                        {toolParts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {toolParts.map((part: any, i: number) => {
                              const toolName = part.toolName || part.toolInvocation?.toolName || part.type.replace(/^tool-/, '');
                              const output = part.output || part.result || part.toolInvocation?.result;
                              const hasError = output?.error;
                              return (
                                <span key={i} className={`inline-flex items-center gap-1.5 text-[10px] border px-2.5 py-1 rounded-full font-medium ${hasError ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                                  {hasError ? '✕' : <IconCheck />} {TOOL_LABELS[toolName] || toolName}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        {textParts.length > 0 && (
                          <div className="bg-white border border-slate-200/80 rounded-2xl rounded-tl-md px-4 py-2.5 text-sm max-w-lg text-slate-800 leading-relaxed shadow-sm">
                            {textParts.map((p: any, i: number) => <div key={i}>{cleanText(p.text)}</div>)}
                          </div>
                        )}
                        {addCartFacts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {addCartFacts.map((out: any, i: number) => (
                              <div key={i} className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 inline-block">
                                Cart updated: {out.dishName} × {out.qty} (₹{out.price})
                              </div>
                            ))}
                          </div>
                        )}
                        {cardCandidates.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
                            {cardCandidates.slice(0, 4).map((c) => (
                              <DishCard key={`${m.id}-${c.id}`} dish={c} isInCart={inCartIds.has(c.id)} onAdd={addDishDirectly} disabled={status === 'streaming' || busy} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {status === 'streaming' && (
              <div className="flex gap-3 items-center text-xs text-slate-400 pl-11 animate-pulse">Genie is crafting your options…</div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-3 border-t border-slate-100 bg-white">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2.5 focus-within:border-orange-400 focus-within:ring-4 focus-within:ring-orange-100 transition">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? 'Listening…' : speaking ? 'Speaking…' : hinglish ? 'Genie se kuch bhi pucho...' : 'Ask Genie to add, remove, or customize...'}
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setHinglish(!hinglish)}
                className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition ${hinglish ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-500'}`}
                title="Hinglish"
              >
                {hinglish ? 'हिं' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() => { if (voiceMode) toggleVoiceMode(); else startListening(); }}
                className={`p-2 rounded-lg border transition ${listening ? 'bg-orange-50 border-orange-300 text-orange-700 animate-pulse' : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700'}`}
                title="Mic (push to talk)"
              >
                <IconMic />
              </button>
              <button
                type="button"
                onClick={toggleVoiceMode}
                className={`p-2 rounded-lg border transition ${voiceMode ? 'bg-emerald-100 border-emerald-300 text-emerald-800' : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700'}`}
                title="Hands-free voice mode"
              >
                <IconVoiceMode />
              </button>
              <button
                type="submit"
                disabled={status === 'streaming'}
                className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white p-2.5 rounded-xl shadow-md shadow-orange-500/25 disabled:opacity-50 transition hover:scale-[1.03] active:scale-95"
                title="Send"
              >
                <IconSend />
              </button>
            </div>
          </form>
        </section>

        <aside className="bg-white/95 rounded-3xl border border-slate-200 shadow-[0_12px_40px_-20px_rgba(0,0,0,0.15)] p-4 flex flex-col h-[78vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-3">
            <div className="font-bold text-sm flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
                <IconCart />
              </span>
              Live Cart &amp; Order Agent
            </div>
            {cartItems.length > 0 && <button onClick={clearCart} className="text-[11px] text-red-600 underline">Clear Cart</button>}
          </div>

          {notice && (
            <div className="mb-2 p-2 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex justify-between">
              <span>{notice}</span>
              <button onClick={() => setNotice(null)} className="font-bold">✕</button>
            </div>
          )}

          {cartItems.length === 0 && !liveOrder && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-2 py-6">
              <IconBag />
              <div className="font-bold text-slate-700 text-sm mt-2">Your cart is empty</div>
              <div className="text-[11px] text-slate-400 mt-1 max-w-[220px]">Pick a dish card on the left to add items — I&apos;ll keep it diet-safe and allergen-safe.</div>
              <div className="mt-4 w-full space-y-2">
                {QUICK_PROMPTS.slice(0, 2).map((q) => (
                  <button key={q.label} onClick={() => setInput(q.prompt)} className="w-full text-left text-[11px] bg-slate-50 border border-slate-200 hover:border-orange-300 hover:bg-orange-50 rounded-xl px-3 py-2 text-slate-600 transition">
                    {q.prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {cartItems.length > 0 && (
            <>
              <ul className="space-y-2 mb-3">
                {cartItems.map((i: any, idx: number) => (
                  <li key={idx} className="text-xs flex justify-between items-center bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <div className="font-bold text-slate-800">{i.name} {i.qty > 1 ? `× ${i.qty}` : ''}</div>
                      <div className="text-slate-500">{i.qty} × ₹{i.price}</div>
                    </div>
                    <div className="font-extrabold text-slate-900">₹{i.subtotal ?? i.qty * i.price}</div>
                  </li>
                ))}
              </ul>
              <div className="border-t border-slate-100 pt-2.5 text-xs space-y-1.5">
                <div className="flex justify-between"><span>Delivery Fee</span><span className="text-emerald-600 font-semibold">FREE with Genie Pass</span></div>
                <div className="flex justify-between"><span>Taxes &amp; Packaging</span><span>₹{taxes}</span></div>
                <div className="flex justify-between text-base font-extrabold pt-1"><span>Total</span><span>₹{grandTotal}</span></div>
                <div className="text-[11px] bg-emerald-50 text-emerald-700 px-2 py-1 rounded-md inline-block font-medium">Budget ₹{profile.budget}: Saved ₹{saved}!</div>
              </div>
              <div className="mt-4 border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50/40 rounded-2xl p-3 text-xs">
                <div className="font-bold mb-1 text-slate-800">Preview Order</div>
                <div className="text-slate-500 mb-2.5">Deliver to: {profile.address || 'Koramangala'} · 25 mins ETA</div>
                {pendingConfirmation ? (
                  <button onClick={confirmOrder} disabled={confirming} className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white py-2.5 rounded-xl font-bold text-xs shadow-md disabled:opacity-50 transition">
                    {confirming ? 'Placing…' : 'Confirm & Place Order (Yes)'}
                  </button>
                ) : (
                  <button onClick={previewOrderDirect} className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white py-2.5 rounded-xl font-bold text-xs shadow-md transition">
                    Preview &amp; Confirm Order
                  </button>
                )}
              </div>
            </>
          )}

          {orderResult && (
            <div className="mt-3 p-2.5 bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-semibold">✅ {orderResult}</div>
          )}

          {liveOrder && (
            <div className="mt-4">
              <div className="text-xs font-bold mb-2">Live Tracking</div>
              <LiveOrderCard
                orderId={liveOrder.orderId}
                status={liveOrder.status}
                etaMinutes={liveOrder.etaMinutes}
                total={liveOrder.total}
                onCancel={cancelLiveOrder}
                cancelling={cancelling}
              />
            </div>
          )}

          <div className="mt-4 text-xs">
            <div className="font-bold mb-2">Order Status Track:</div>
            {isCancelled ? (
              <span className="px-2.5 py-1.5 rounded-md font-bold bg-red-100 text-red-700 border border-red-200">CANCELLED</span>
            ) : (
              <div className="flex items-center gap-1 text-[10px]">
                {STATUS_STEPS.map((s, idx) => (
                  <span key={s} className={`px-1.5 py-1 rounded-md font-semibold ${orderId && idx <= currentStepIdx ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-400'}`}>{s.slice(0, 6)}</span>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>

      {showAuth && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md space-y-4 text-sm shadow-2xl">
            <div className="flex justify-between items-center">
              <div>
                <div className="font-extrabold text-lg text-slate-900">Welcome to Twiggy Genie</div>
                <div className="text-xs text-slate-500">Sign in, sign up, or continue as guest</div>
              </div>
              {userId && <button onClick={() => setShowAuth(false)} className="text-slate-500 text-lg">✕</button>}
            </div>

            {authMode === 'onboard' && (
              <div className="space-y-2">
                <button onClick={() => setAuthMode('register')} className="w-full bg-gradient-to-r from-orange-500 to-amber-500 text-white py-2.5 rounded-xl font-bold">Sign Up</button>
                <button onClick={() => setAuthMode('login')} className="w-full border border-slate-300 py-2.5 rounded-xl font-semibold">Log In</button>
                <button onClick={() => setAuthMode('guest')} className="w-full text-xs text-slate-500 underline">Continue as guest</button>
              </div>
            )}

            {authMode === 'guest' && (
              <div className="space-y-2.5">
                <div className="font-semibold text-slate-700">Guest preferences</div>
                <select value={authCity} onChange={(e) => setAuthCity(e.target.value)} className="w-full border rounded-xl px-3 py-2">
                  {CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <select value={authDiet} onChange={(e) => setAuthDiet(e.target.value)} className="w-full border rounded-xl px-3 py-2">
                  {DIETS.map((d) => <option key={d}>{d}</option>)}
                </select>
                <div>
                  <div className="text-xs font-semibold mb-1">Allergens</div>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGENS.map((a) => (
                      <label key={a} className="text-xs inline-flex items-center gap-1">
                        <input type="checkbox" checked={authAllergens.includes(a)} onChange={(e) => {
                          const next = e.target.checked ? [...authAllergens, a] : authAllergens.filter((x) => x !== a);
                          setAuthAllergens(next);
                        }} /> {a}
                      </label>
                    ))}
                  </div>
                </div>
                <input type="number" value={authBudget} onChange={(e) => setAuthBudget(Number(e.target.value))} placeholder="Budget ₹" className="w-full border rounded-xl px-3 py-2" />
                <button onClick={continueAsGuest} className="w-full bg-gradient-to-r from-orange-500 to-amber-500 text-white py-2.5 rounded-xl font-bold">Continue as Guest</button>
                <button type="button" onClick={() => setAuthMode('onboard')} className="text-xs text-slate-500 underline">Back</button>
              </div>
            )}

            {(authMode === 'login' || authMode === 'register') && (
              <form onSubmit={handleAuth} className="space-y-2.5">
                {authMode === 'register' && (
                  <>
                    <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Name" className="w-full border rounded-xl px-3 py-2" />
                    <input value={authAddress} onChange={(e) => setAuthAddress(e.target.value)} placeholder="Address" className="w-full border rounded-xl px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2">
                      <select value={authCity} onChange={(e) => setAuthCity(e.target.value)} className="w-full border rounded-xl px-3 py-2">
                        {CITIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                      <select value={authDiet} onChange={(e) => setAuthDiet(e.target.value)} className="w-full border rounded-xl px-3 py-2">
                        {DIETS.map((d) => <option key={d}>{d}</option>)}
                      </select>
                    </div>
                    <div className="text-xs">
                      <div className="font-semibold mb-1">Allergens</div>
                      <div className="flex flex-wrap gap-2">
                        {ALLERGENS.map((a) => (
                          <label key={a} className="inline-flex items-center gap-1">
                            <input type="checkbox" checked={authAllergens.includes(a)} onChange={(e) => {
                              const next = e.target.checked ? [...authAllergens, a] : authAllergens.filter((x) => x !== a);
                              setAuthAllergens(next);
                            }} /> {a}
                          </label>
                        ))}
                      </div>
                    </div>
                    <input type="number" value={authBudget} onChange={(e) => setAuthBudget(Number(e.target.value))} placeholder="Budget ₹" className="w-full border rounded-xl px-3 py-2" />
                  </>
                )}
                <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email" type="email" required className="w-full border rounded-xl px-3 py-2" />
                <input value={authPass} onChange={(e) => setAuthPass(e.target.value)} placeholder="Password" type="password" required className="w-full border rounded-xl px-3 py-2" />
                <button type="submit" className="w-full bg-gradient-to-r from-orange-500 to-amber-500 text-white py-2.5 rounded-xl font-bold">
                  {authMode === 'login' ? 'Log In' : 'Create Account'}
                </button>
                <div className="flex justify-between text-xs text-slate-500 pt-1">
                  <button type="button" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')} className="underline">
                    {authMode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Log in'}
                  </button>
                  <button type="button" onClick={() => setAuthMode('onboard')} className="underline">Back</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {confirmReplace && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 text-sm shadow-2xl">
            <div className="font-bold text-base">Replace your cart?</div>
            <div className="text-xs text-slate-600">
              Your cart already has items from another restaurant. Twiggy allows ordering from one restaurant per order. Replace your cart with <span className="font-bold text-slate-900">{confirmReplace.name}</span> from <span className="font-bold text-slate-900">{confirmReplace.restaurantName}</span>?
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setConfirmReplace(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold">Cancel</button>
              <button onClick={replaceCartWithDish} className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold">Replace Cart</button>
            </div>
          </div>
        </div>
      )}

      {showGroup && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 text-sm shadow-2xl">
            <div className="flex justify-between items-center">
              <div className="font-bold text-base">Group Order</div>
              <button onClick={() => setShowGroup(false)} className="text-slate-500">✕</button>
            </div>
            {groupCode ? (
              <>
                <div className="text-xs text-slate-600">Share this code/link with friends. Everyone who opens the link shares this cart.</div>
                <div className="text-lg font-extrabold text-orange-600 tracking-widest bg-orange-50 border border-orange-200 rounded-xl py-2 text-center">{groupCode}</div>
                <div className="text-[11px] text-slate-500 break-all">Link: {typeof window !== 'undefined' ? `${window.location.origin}/?group=${groupCode}` : ''}</div>
              </>
            ) : (
              <div className="text-xs text-slate-500">Click Group to generate a shared cart code.</div>
            )}
          </div>
        </div>
      )}

      {showOrderHistory && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-lg space-y-3 text-sm shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center">
              <div className="font-bold text-base">Order History</div>
              <button onClick={() => setShowOrderHistory(false)} className="text-slate-500 text-lg leading-none">✕</button>
            </div>
            {ordersHistory.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">No orders yet. Place an order from Genie to see it here!</div>
            ) : (
              <div className="overflow-y-auto space-y-3 pr-1">
                {ordersHistory.map((o: any) => {
                  const isOpen = expandedOrderId === o.id;
                  const items = Array.isArray(o.items) ? o.items : [];
                  const dateStr = o.placedAt ? new Date(o.placedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
                  return (
                    <div key={o.id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/60">
                      <button onClick={() => setExpandedOrderId(isOpen ? null : o.id)} className="w-full text-left p-3 flex items-center justify-between hover:bg-slate-100 transition">
                        <div>
                          <div className="font-bold text-slate-800">{o.restaurantName}</div>
                          <div className="text-[11px] text-slate-500">{dateStr} · {items.length} item(s)</div>
                        </div>
                        <div className="text-right">
                          <div className="font-extrabold text-slate-900">₹{o.total}</div>
                          <div className="text-[10px] font-semibold text-emerald-700">{o.status}</div>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="p-3 border-t border-slate-200 bg-white space-y-2 text-xs">
                          <div className="font-semibold text-slate-700">Items in this order:</div>
                          {items.length === 0 ? (
                            <div className="text-slate-400">Item details not available for this older order.</div>
                          ) : (
                            <ul className="space-y-1.5">
                              {items.map((it: any, idx: number) => (
                                <li key={idx} className="flex justify-between items-center bg-slate-50 rounded-lg px-2 py-1.5">
                                  <div>
                                    <span className="font-semibold text-slate-800">{it.name}</span>
                                    <span className="text-slate-500"> × {it.qty || 1}</span>
                                  </div>
                                  <span className="font-bold">₹{(it.price || 0) * (it.qty || 1)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-100">
                            <span>Total</span>
                            <span>₹{o.total}</span>
                          </div>
                          <button onClick={() => reorderFromHistory(o)} disabled={reordering || items.length === 0} className="w-full mt-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white py-2 rounded-lg font-bold text-xs disabled:opacity-50">
                            {reordering ? 'Adding items...' : 'Order Again'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
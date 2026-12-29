// Shared API, Formatting, Toast & XSS Helpers
const formatINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const escapeHTML = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const API = (() => {
  async function req(url, opts = {}, retried = false) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      credentials: 'include',
      ...opts,
      headers,
      body: !opts.body || opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body),
    });
    if (res.status === 401 && !retried && !url.startsWith('/api/auth/')) {
      const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      if (r.ok) return req(url, opts, true);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }
  return {
    get: (u) => req(u, { method: 'GET' }),
    post: (u, b) => req(u, { method: 'POST', body: b }),
    patch: (u, b) => req(u, { method: 'PATCH', body: b }),
    del: (u) => req(u, { method: 'DELETE' }),
    upload: (u, fd) => req(u, { method: 'POST', body: fd }),
  };
})();

const HI_CATS = {
  'All': 'सभी',
  'Delhi Chaat': 'दिल्ली चाट',
  'Fast Food': 'फ़ास्ट फ़ूड',
  'Tandoor Starters': 'तंदूर स्टार्टर्स',
  'Main Course': 'मुख्य व्यंजन',
  'Indian Breads': 'तंदूरी रोटी / नान',
  'Biryani & Rice': 'बिरयानी व चावल',
  'Royal Thalis': 'शाही थाली',
  'Mithai & Desserts': 'मिठाई व डेज़र्ट',
  'Drinks': 'पेय / ड्रिंक्स',
};
const catLabel = (c, lang) => (lang === 'hi' ? (HI_CATS[c] || c) : c);

let _toastTimer;
function showToast(msg, type = 'ok') {
  let el = document.getElementById('rk-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rk-toast';
    el.style.cssText =
      'position:fixed;bottom:calc(env(safe-area-inset-bottom, 0px) + 92px);left:50%;transform:translateX(-50%) translateY(16px);opacity:0;transition:all .25s ease;z-index:9999;pointer-events:none;padding:11px 20px;max-width:calc(100vw - 32px);text-align:center;border-radius:3px;font-size:13px;font-weight:600;letter-spacing:.01em;box-shadow:0 12px 32px rgba(22,19,17,.22);';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.background = type === 'err' ? '#8f2d24' : '#161311';
  el.style.color = '#f6f2ea';
  el.style.opacity = '1';
  el.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(-50%) translateY(16px)';
  }, 3200);
}

// Gentle Web Audio chime for new Kitchen KDS orders
function playKitchenChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // Browser autoplay policies may block until first click
  }
}

async function applyBrandMeta() {
  try {
    const b = await API.get('/api/config/brand');
    document.querySelectorAll('[data-brand-name]').forEach((el) => (el.textContent = b.name));
    document.querySelectorAll('[data-brand-city]').forEach((el) => (el.textContent = b.city));
    document.querySelectorAll('[data-brand-phone]').forEach((el) => (el.textContent = b.phone));
    document.querySelectorAll('[data-brand-gstin]').forEach((el) => (el.textContent = b.gstin));
  } catch {
    // ignore
  }
}

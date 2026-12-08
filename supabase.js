// Minimal Supabase REST (PostgREST) client. No dependency, anon key only.
// Config comes from config.js (window.APP_CONFIG); see config.example.js.
const Supabase = (() => {
  const cfg = window.APP_CONFIG || {};
  const TIMEOUT_MS = 15000;

  const isConfigured = () => Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  async function request(path, { method = 'GET', body, headers = {} } = {}) {
    if (!isConfigured()) throw new Error('Supabase is not configured');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${cfg.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
        method,
        signal: ctrl.signal,
        headers: {
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Supabase ${res.status}: ${text.slice(0, 200)}`);
      }
      return res.status === 204 ? null : res.json().catch(() => null);
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Supabase request timed out');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    isConfigured,
    // return=minimal: the anon role has no SELECT on some tables (feedback), so never ask for the row back.
    insert: (table, row) =>
      request(table, { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } }),
    select: (table, query) => request(`${table}?${query}`),
  };
})();

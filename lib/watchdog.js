'use strict';
// Wächter: überwacht HomeLite selbst und jede Erweiterung (Plugin) und greift ein, wenn etwas nicht passt.
// Erweiterungen: nicht gestartet / eigene health()-Prüfung schlägt fehl / alle Geräte dauerhaft offline
//   → nach 3 fehlerhaften Prüfungen in Folge (≈3 min) wird die Erweiterung neu gestartet (max. 3× pro Stunde), dazu Benachrichtigung.
// HomeLite: Event-Loop blockiert, zu viel Arbeitsspeicher (→ Neustart unter systemd), Datenträger fast voll.
const fs = require('fs');

module.exports = function createWatchdog({ store, plugins, devices, log, notify, restartCore, underSystemd, dataPath }) {
  const KEY = 'watchdog:events';
  const GRACE = 120e3;       // nach dem Start nichts beanstanden
  const TICK = 60e3;
  const FAILS = 3;           // fehlerhafte Prüfungen bis zum Eingriff
  const OFFLINE_MS = 10 * 60e3;
  const MAX_RESTARTS = 3;    // pro Stunde und Erweiterung
  const RSS_MAX = 1.5 * 1024 ** 3;
  const started = Date.now();
  const state = new Map();   // id -> { fails, bad, restarts: [ts], since, offlineSince, gaveUp }
  const cool = new Map();    // Benachrichtigungs-Sperre je Schlüssel
  let status = [], broken = [], lastBroken = '';
  let lagMax = 0, last = Date.now();

  function events() { const e = store.kvGet(KEY); return Array.isArray(e) ? e : []; }
  function event(level, text) {
    const e = [{ ts: Date.now(), level, text }, ...events()].slice(0, 60);
    store.kvSet(KEY, e);
    log(level === 'error' ? 'error' : 'warn', 'Wächter: ' + text);
  }
  function tell(key, title, msg, ms = 3600e3) {
    if (Date.now() - (cool.get(key) || 0) < ms) return;
    cool.set(key, Date.now());
    Promise.resolve(notify(title, msg)).catch(() => {});
  }

  // Event-Loop-Verzögerung messen
  const lagT = setInterval(() => { const now = Date.now(); lagMax = Math.max(lagMax, now - last - 1000); last = now; }, 1000);
  lagT.unref();

  async function checkPlugin(p) {
    const id = p.id;
    const s = state.get(id) || { fails: 0, bad: '', restarts: [], offlineSince: 0, gaveUp: false };
    state.set(id, s);
    let problem = '';
    if (!p.running) problem = 'nicht gestartet' + (p.error ? ' – ' + p.error : '');
    else {
      let hr = null;
      try { hr = await plugins.health(id); } catch (e) { hr = { ok: false, msg: 'Prüfung fehlgeschlagen: ' + e.message }; }
      if (hr && hr.ok === false) problem = hr.msg || 'meldet Störung';
      const own = devices.list.filter((d) => d.driver === 'plugin' && d.plugin === id && !d.pending);
      if (!problem && own.length) {
        const allOff = own.every((d) => (devices.states.get(d.id) || {}).online === false);
        if (allOff) { s.offlineSince = s.offlineSince || Date.now(); if (Date.now() - s.offlineSince > OFFLINE_MS) problem = `alle ${own.length} Geräte seit über 10 min offline`; }
        else s.offlineSince = 0;
      } else s.offlineSince = 0;
    }
    if (!problem) {
      if (s.bad) { event('info', `Erweiterung „${p.name}“ läuft wieder (${s.bad})`); tell('ok:' + id, 'HomeLite: Erweiterung wieder in Ordnung', `„${p.name}“ läuft wieder.`, 0); }
      s.fails = 0; s.bad = ''; s.gaveUp = false;
      return { id, name: p.name, ok: true, msg: 'in Ordnung' };
    }
    s.fails++; s.bad = problem;
    if (s.fails >= FAILS) {
      s.restarts = s.restarts.filter((t) => Date.now() - t < 3600e3);
      if (s.restarts.length >= MAX_RESTARTS) {
        if (!s.gaveUp) { s.gaveUp = true; event('error', `Erweiterung „${p.name}“ dauerhaft gestört (${problem}) – ${MAX_RESTARTS} Neustarts in einer Stunde helfen nicht`); tell('giveup:' + id, 'HomeLite: Erweiterung dauerhaft gestört', `„${p.name}“: ${problem}. Automatische Neustarts helfen nicht – bitte prüfen.`); }
      } else {
        s.restarts.push(Date.now()); s.fails = 0;
        event('warn', `Erweiterung „${p.name}“ wird neu gestartet (${problem})`);
        tell('restart:' + id, 'HomeLite: Erweiterung neu gestartet', `„${p.name}“: ${problem}`);
        try { await plugins.restart(id); } catch (e) { event('error', `Neustart von „${p.name}“ fehlgeschlagen: ${e.message}`); }
      }
    }
    return { id, name: p.name, ok: false, msg: problem };
  }

  // Merkt sich je Plugin-Gerät Plugin, Schlüssel und Namen. Wird ein Gerät neu angelegt (neue ID), findet der Wächter darüber das Nachfolgegerät.
  const MAP = 'watchdog:devmap';
  function remember() {
    const old = store.kvGet(MAP) || {};
    const cur = {};
    for (const d of devices.list) if (d.driver === 'plugin' && d.plugin && d.key) cur[d.id] = { plugin: d.plugin, key: d.key, name: d.name };
    // gelöschte Geräte bleiben 60 Tage im Gedächtnis, damit eine spätere Neuanlage zugeordnet werden kann
    const now = Date.now();
    const merged = { ...cur };
    for (const [id, v] of Object.entries(old)) if (!cur[id] && !devices.list.some((d) => d.id === id)) merged[id] = { ...v, gone: v.gone || now };
    for (const [id, v] of Object.entries(merged)) if (v.gone && now - v.gone > 60 * 86400e3) delete merged[id];
    if (JSON.stringify(old) !== JSON.stringify(merged)) store.kvSet(MAP, merged);
    return merged;
  }
  // Automationen auf das Nachfolgegerät umstellen (gleiches Plugin + gleicher Schlüssel, sonst gleicher Name)
  function heal() {
    const known = remember();
    const ids = new Set(devices.list.map((d) => d.id));
    const successor = (oldId) => {
      const m = known[oldId]; if (!m) return null;
      const c = devices.list.filter((d) => d.driver === 'plugin' && d.plugin === m.plugin);
      return c.find((d) => d.key === m.key) || c.find((d) => d.name === m.name) || null;
    };
    const fixes = [];
    for (const a of (store.cfg.automations || [])) {
      const done = [];
      const walk = (x) => {
        if (Array.isArray(x)) { x.forEach(walk); return; }
        if (!x || typeof x !== 'object') return;
        for (const k of Object.keys(x)) {
          const v = x[k];
          if (k === 'device' || k === 'device2') {
            const id = v && typeof v === 'object' ? v.id : v;
            if (typeof id === 'string' && id && !ids.has(id)) {
              const n = successor(id);
              if (n) { x[k] = v && typeof v === 'object' ? { ...v, id: n.id, name: n.name } : n.id; done.push(`${(known[id] || {}).name || id} → ${n.name}`); }
            }
          } else walk(v);
        }
      };
      walk([a.triggers, a.conditions, a.actions]);
      if (done.length) fixes.push({ name: a.name, done });
    }
    if (fixes.length) {
      store.save();
      for (const f of fixes) event('info', `Automation „${f.name}“ automatisch auf neue Geräte umgestellt: ${[...new Set(f.done)].join(', ')}`);
      tell('healed', 'HomeLite: Automationen angepasst', fixes.map((f) => `„${f.name}“: ${[...new Set(f.done)].join(', ')}`).join('\n'), 0);
    }
  }

  // Automationen, die auf gelöschte Geräte zeigen (z. B. nach erneutem Anlernen), laufen still ins Leere
  function brokenRefs() {
    const ids = new Set(devices.list.map((d) => d.id));
    const out = [];
    const scan = (x, hit) => {
      if (Array.isArray(x)) { x.forEach((y) => scan(y, hit)); return; }
      if (!x || typeof x !== 'object') return;
      for (const [k, v] of Object.entries(x)) {
        if (k === 'device' || k === 'device2') { const id = v && typeof v === 'object' ? v.id : v; if (typeof id === 'string' && id && !ids.has(id) && !hit.includes(id)) hit.push(id); }
        else scan(v, hit);
      }
    };
    for (const a of (store.cfg.automations || [])) {
      if (a.enabled === false) continue;
      const hit = []; scan([a.triggers, a.conditions, a.actions], hit);
      if (hit.length) out.push({ name: a.name, ids: hit });
    }
    return out;
  }

  async function tick() {
    if (Date.now() - started < GRACE) return;
    const out = [];
    for (const p of plugins.snapshot() || []) { if (p.enabled) { try { out.push(await checkPlugin(p)); } catch (e) { log('warn', 'Wächter: ' + e.message); } } }
    status = out;
    try {
      heal();
      const br = brokenRefs();
      broken = br; if (!br.length) lastBroken = '';
      const sig = JSON.stringify(br.map((b) => [b.name, b.ids]));
      if (br.length && sig !== lastBroken) { lastBroken = sig; const txt = br.slice(0, 5).map((b) => `„${b.name}“`).join(', ') + (br.length > 5 ? ` und ${br.length - 5} weitere` : ''); event('warn', `${br.length} Automation(en) zeigen auf gelöschte Geräte: ${txt}`); tell('broken', 'HomeLite: Automationen ohne Gerät', `${br.length} Automation(en) zeigen auf gelöschte Geräte und laufen nicht: ${txt}. Bitte Gerät neu zuordnen.`, 24 * 3600e3); }
    } catch (e) { log('warn', 'Wächter: ' + e.message); }
    // HomeLite selbst
    const lag = lagMax; lagMax = 0;
    if (lag > 5000) { event('warn', `HomeLite war ${Math.round(lag / 1000)} s blockiert (Event-Loop)`); tell('lag', 'HomeLite: Verzögerung', `HomeLite war ${Math.round(lag / 1000)} s nicht ansprechbar.`); }
    const rss = process.memoryUsage().rss;
    if (rss > RSS_MAX && process.uptime() > 600) {
      if (underSystemd()) { event('error', `Arbeitsspeicher ${Math.round(rss / 1048576)} MB – HomeLite startet neu`); tell('rss', 'HomeLite: Neustart wegen Speicher', `HomeLite belegte ${Math.round(rss / 1048576)} MB und wurde neu gestartet.`, 0); try { restartCore(); } catch { /* ignorieren */ } }
      else { event('warn', `Arbeitsspeicher ${Math.round(rss / 1048576)} MB (kein automatischer Neustart ohne systemd)`); }
    }
    try {
      const fsx = fs.statfsSync(dataPath);
      const free = fsx.bavail * fsx.bsize, total = fsx.blocks * fsx.bsize;
      if (free < 500 * 1048576 || free / total < 0.05) { event('warn', `Datenträger fast voll: ${Math.round(free / 1048576)} MB frei`); tell('disk', 'HomeLite: Datenträger fast voll', `Nur noch ${Math.round(free / 1048576)} MB frei.`, 6 * 3600e3); }
    } catch { /* statfs nicht verfügbar */ }
  }

  setTimeout(() => { try { remember(); } catch { /* ignorieren */ } }, 20000).unref();
  const t = setInterval(() => { tick().catch((e) => log('warn', 'Wächter: ' + e.message)); }, TICK);
  t.unref();

  function snapshot() {
    let free = null;
    try { const f = fs.statfsSync(dataPath); free = Math.round(f.bavail * f.bsize / 1048576); } catch { /* egal */ }
    return { plugins: status, events: events().slice(0, 30), core: { rssMb: Math.round(process.memoryUsage().rss / 1048576), freeMb: free, uptime: Math.round(process.uptime()) }, grace: Date.now() - started < GRACE, broken };
  }
  return { snapshot, tick, heal, brokenRefs };
};

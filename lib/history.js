'use strict';
// Verlauf: wann und wie wurden Schalter, Lichter, Rollos, Schlösser und Taster betätigt.
// Quelle (k): ui (HomeLite-Oberfläche), auto (Automation/Szene), mcp (KI), heat (Heizung),
//             sys (System/Sonstiges), ext (am Gerät / Wandschalter / Hersteller-App – nicht von HomeLite ausgelöst)
const MAX = 5000;
const MAX_AGE = 120 * 86400e3;
const TYPES = new Set(['switch', 'light', 'cover', 'lock', 'event']);

module.exports = function createHistory({ store, devices, sse }) {
  let list = [];
  try { const v = store.kvGet('history'); if (Array.isArray(v)) list = v; } catch { /* leer */ }
  const marks = new Map(); // Geräte-ID -> { by, until }
  let timer = null;

  function trim() {
    const min = Date.now() - MAX_AGE;
    while (list.length && (list.length > MAX || list[0].ts < min)) list.shift();
  }
  trim();

  function flush() {
    clearTimeout(timer);
    timer = null;
    try { trim(); store.kvSet('history', list); } catch { /* Verlauf ist nicht kritisch */ }
  }
  function saveSoon() { if (!timer) timer = setTimeout(flush, 3000); }

  // Vor einer Steuerung aufrufen: der nächste Zustandswechsel des Geräts gehört dann zu dieser Quelle.
  function mark(dev, by) {
    if (!dev || !TYPES.has(dev.type)) return;
    marks.set(dev.id, { by: by || { k: 'sys' }, until: Date.now() + (dev.type === 'cover' ? 180e3 : 20e3) });
  }

  function take(dev) {
    const m = marks.get(dev.id);
    if (!m) return null;
    if (m.until < Date.now()) { marks.delete(dev.id); return null; }
    m.until = Math.min(m.until, Date.now() + 4000); // Echos desselben Befehls noch zuordnen, dann freigeben
    return m.by;
  }

  function push(dev, a, v, by, st) {
    const e = { ts: Date.now(), id: dev.id, n: dev.name, r: dev.room || '', ty: dev.type, a };
    if (v !== undefined && v !== null && v !== '') e.v = v;
    e.k = (by && by.k) || 'ext';
    if (by && by.w) e.w = String(by.w).slice(0, 120);
    if (by && by.x) e.x = String(by.x).slice(0, 120);
    // Dimm-Verläufe zusammenfassen: gleiche Quelle, gleiches Gerät, wenige Sekunden
    const last = list[list.length - 1];
    if (a === 'brightness' && last && last.id === e.id && last.a === 'brightness' && last.k === e.k && last.w === e.w && e.ts - last.ts < 5000) {
      Object.assign(last, e);
      sse({ t: 'history', e, replace: true });
    } else {
      list.push(e);
      sse({ t: 'history', e });
    }
    saveSoon();
  }

  function onState(dev, st, prev, force) {
    try { record(dev, st); } catch { /* Verlauf ist nicht kritisch */ }
    if (!dev || !TYPES.has(dev.type) || dev.driver === 'dew' || dev.driver === 'appletv') return;
    prev = prev || {};
    if (dev.type === 'event') {
      if (st.value !== undefined && st.value !== '') push(dev, 'press', String(st.value), { k: 'ext' }, st);
      return;
    }
    if (dev.type === 'switch' || dev.type === 'light') {
      if (st.on === undefined || prev.on === undefined) return; // erste Meldung nach dem Start ist keine Betätigung
      if (st.on !== prev.on) { push(dev, st.on ? 'on' : 'off', undefined, take(dev), st); return; }
      if (dev.type === 'light' && st.on && st.brightness !== undefined && prev.brightness !== undefined && Math.round(st.brightness) !== Math.round(prev.brightness)) {
        push(dev, 'brightness', Math.round(st.brightness), take(dev), st);
      }
      return;
    }
    // cover / lock
    if (st.state === undefined || prev.state === undefined || st.state === prev.state) return;
    push(dev, st.state, undefined, take(dev), st);
  }

  function query({ dev, k, before, limit, q } = {}) {
    const lim = Math.min(Math.max(Number(limit) || 300, 1), 2000);
    const needle = String(q || '').toLowerCase();
    const out = [];
    for (let i = list.length - 1; i >= 0 && out.length < lim; i--) {
      const e = list[i];
      if (before && e.ts >= before) continue;
      if (dev && e.id !== dev) continue;
      if (k && e.k !== k) continue;
      if (needle && !`${e.n} ${e.r} ${e.w || ''} ${e.x || ''}`.toLowerCase().includes(needle)) continue;
      out.push(e);
    }
    return out;
  }

  function clear() { list = []; flush(); }

  // ---------- Wertverlauf je Gerät (für die Verlaufsansicht per langem Druck im Dashboard) ----------
  // Punkte [Sekunden, Wert]: Sensor/Thermostat = Zahl, Schalter/Licht/Binär = 1 (an) / 0 (aus)
  const S_AGE = 10 * 86400e3, S_MAX = 2000;
  const series = new Map();   // id -> { pts: [[ts_s, v]], dirty }
  let sTimer = null;
  function serOf(id) {
    let o = series.get(id);
    if (!o) {
      let pts = [];
      try { const v = store.kvGet('series:' + id); if (Array.isArray(v)) pts = v; } catch { /* leer */ }
      o = { pts, dirty: false }; series.set(id, o);
    }
    return o;
  }
  function record(dev, st) {
    if (!dev || !st || dev.pending) return;
    let v, discrete = false;
    if (dev.type === 'sensor') { v = typeof st.value === 'number' ? st.value : (st.value !== '' && st.value != null && isFinite(Number(st.value)) ? Number(st.value) : undefined); }
    else if (dev.type === 'thermostat') v = typeof st.current === 'number' ? st.current : undefined;
    else if (dev.type === 'switch' || dev.type === 'light' || dev.type === 'binary') { if (st.on !== undefined && st.on !== null) { v = st.on ? 1 : 0; discrete = true; } }
    if (v === undefined || !isFinite(v)) return;
    v = Math.round(v * 100) / 100;
    const o = serOf(dev.id), now = Math.round(Date.now() / 1000), last = o.pts[o.pts.length - 1];
    if (last) {
      const same = last[1] === v, dt = now - last[0];
      if (discrete ? same && dt < 3600 : (same && dt < 1800) || (!same && dt < 60)) return; // Wertgleiche/zu dichte Punkte weglassen, alle 30 min ein Lebenszeichen
    }
    o.pts.push([now, v]); o.dirty = true;
    const min = now - S_AGE / 1000;
    while (o.pts.length > S_MAX || (o.pts.length && o.pts[0][0] < min)) o.pts.shift();
    if (!sTimer) sTimer = setTimeout(flushSeries, 300e3);
  }
  function flushSeries() {
    clearTimeout(sTimer); sTimer = null;
    const dirty = [...series].filter(([, o]) => o.dirty);
    if (!dirty.length) return;
    try { store.tx(() => { for (const [id, o] of dirty) store.kvSet('series:' + id, o.pts); }); for (const [, o] of dirty) o.dirty = false; } catch { /* nicht kritisch */ }
  }
  function seriesQuery(id, hours) {
    const from = Math.round(Date.now() / 1000) - Math.max(1, Math.min(240, Number(hours) || 24)) * 3600;
    const pts = serOf(id).pts;
    let i = 0; while (i < pts.length && pts[i][0] < from) i++;
    const out = pts.slice(i);
    if (i > 0) out.unshift([from, pts[i - 1][1]]); // Wert zu Beginn des Zeitraums
    return out;
  }
  const flushAll = flush;
  function flushEverything() { flushAll(); flushSeries(); }

  return { mark, onState, query, clear, flush: flushEverything, count: () => list.length, record, seriesQuery };
};

// „Quelle“ aus der Browser-Kennung ableiten (nur grob, für die Anzeige)
module.exports.clientName = (ua) => {
  const s = String(ua || '');
  if (/iPhone/.test(s)) return 'iPhone';
  if (/iPad/.test(s)) return 'iPad';
  if (/Android/.test(s)) return 'Android';
  if (/Macintosh|Mac OS/.test(s)) return 'Mac';
  if (/Windows/.test(s)) return 'Windows';
  if (/Linux/.test(s)) return 'Linux';
  return '';
};

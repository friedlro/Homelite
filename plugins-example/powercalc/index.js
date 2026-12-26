'use strict';
// Powercalc für HomeLite: berechnet die Leistung von Geräten ohne eigene Messung, legt Sensoren (W, kWh) an
// und meldet die Geräte dem Energie-Dashboard (api.energy.setConsumers, ab HomeLite 1.36.7).
const https = require('https');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const LIB_BASE = 'https://raw.githubusercontent.com/bramstroker/homeassistant-powercalc/master/profile_library';
const slug = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const num = (v, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- Berechnung (rein, ohne Plugin-API; wird auch getestet) ----------
const isOn = (st) => {
  if (!st) return false;
  if (st.on !== undefined && st.on !== null) return !!st.on;
  const v = Number(st.value);
  return isFinite(v) && v > 0;
};
function interp(points, x) {   // Stützpunkte [[x, y], …] (aufsteigend nach x), außerhalb gedeckelt
  if (!points.length) return 0;
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) { const [x0, y0] = points[i - 1], [x1, y1] = points[i]; return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  }
  return points[points.length - 1][1];
}
// Leistung eines eingeschalteten Geräts nach Strategie. get(devId) liefert den Zustand eines anderen Geräts.
function strategyPower(s, st, get) {
  if (!s) return 0;
  switch (s.type) {
    case 'fixed': return num(s.power);
    case 'linear': {
      const x = Number((st || {})[s.attr || 'brightness']);
      if (!isFinite(x)) return num(s.max, num(s.min));
      if (Array.isArray(s.points) && s.points.length >= 2) return interp([...s.points].sort((a, b) => a[0] - b[0]), x);
      const a0 = num(s.attrMin, 0), a1 = num(s.attrMax, 100);
      const f = a1 === a0 ? 1 : Math.max(0, Math.min(1, (x - a0) / (a1 - a0)));
      return num(s.min) + (num(s.max) - num(s.min)) * f;
    }
    case 'multi': return (s.items || []).reduce((t, it) => t + (isOn(get(it.dev)) ? num(it.power) : 0), 0);
    case 'composite': return (s.parts || []).reduce((t, p) => t + strategyPower(p, st, get), 0);
    default: return 0;
  }
}
function entryPower(e, st, get) {
  const s = e.strategy || {};
  const src = s.type === 'multi' ? { on: true } : st;   // Mehrfachschalter hängt nicht an einem Quellgerät
  if (st && st.online === false && s.type !== 'multi') return { w: 0, state: 'offline' };
  const on = s.type === 'multi' ? true : isOn(src);
  const w = on ? strategyPower(s, st, get) : num(e.standby);
  return { w: Math.max(0, w * (num(e.multiply, 1) || 1)), state: on ? 'on' : 'off' };
}

// ---------- Powercalc-Bibliothek ----------
function csvPoints(text, valCols) {   // "bri,mired,watt" → Helligkeit (%) → mittlere Leistung
  const rows = String(text).split(/\r?\n/).slice(1).map((l) => l.split(',').map(Number)).filter((r) => r.length >= 2 && r.every((x) => isFinite(x)));
  const by = new Map();
  for (const r of rows) { const b = r[0], w = r[r.length - 1]; const a = by.get(b) || [0, 0]; a[0] += w; a[1]++; by.set(b, a); }
  const pts = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([b, [s, n]]) => [r2((b / 255) * 100), r2(s / n)]);
  if (pts.length > 24) { const step = (pts.length - 1) / 23; const out = []; for (let i = 0; i < 24; i++) out.push(pts[Math.round(i * step)]); return out; }
  return pts;
}
function strategyFromModel(model, files) {   // files: { name: Text }
  const t = model.calculation_strategy;
  const standby = num(model.standby_power);
  if (t === 'fixed') { const c = model.fixed_config || {}; if (c.power !== undefined) return { strategy: { type: 'fixed', power: num(c.power) }, standby }; if (c.states_power) { const v = Object.values(c.states_power).map(Number).filter(isFinite); return { strategy: { type: 'fixed', power: v.length ? Math.max(...v) : 0 }, standby, note: 'Zustandsabhängige Leistung wurde auf den höchsten Wert vereinfacht.' }; } return { strategy: { type: 'fixed', power: 0 }, standby, note: 'Keine feste Leistung im Profil.' }; }
  if (t === 'linear') {
    const c = model.linear_config || {};
    const cal = Array.isArray(c.calibrate) ? c.calibrate.map((x) => String(x).split(/\s*->\s*/).map(Number)).filter((p) => p.length === 2 && p.every(isFinite)) : [];
    const attr = c.attribute || 'brightness';
    if (cal.length >= 2) return { strategy: { type: 'linear', attr, points: cal }, standby };
    return { strategy: { type: 'linear', attr, min: num(c.min_power), max: num(c.max_power), attrMin: 0, attrMax: 100 }, standby };
  }
  if (t === 'lut') {
    for (const f of ['brightness.csv', 'color_temp.csv', 'hs.csv']) {
      if (!files[f]) continue;
      const pts = f === 'brightness.csv' ? String(files[f]).split(/\r?\n/).slice(1).map((l) => l.split(',').map(Number)).filter((r) => r.length >= 2).map((r) => [r2((r[0] / 255) * 100), r[1]]) : csvPoints(files[f]);
      if (pts.length >= 2) return { strategy: { type: 'linear', attr: 'brightness', points: pts }, standby, note: 'Die Kennlinie gilt für die Helligkeit; Farbe und Farbtemperatur werden gemittelt.' };
    }
    return null;
  }
  if (t === 'multi_switch') { const c = model.multi_switch_config || {}; return { strategy: { type: 'multi', items: [] }, standby, note: `Mehrfachschalter: pro Schalter ${num(c.power)} W – Geräte unter „Erweitert“ eintragen.`, perSwitch: num(c.power) }; }
  const rated = model.device_specs && num(model.device_specs.rated_power, 0);
  if (rated) return { strategy: { type: 'fixed', power: rated }, standby, note: `Strategie „${t}“ wird nicht unterstützt; Nennleistung ${rated} W als feste Leistung übernommen.` };
  return null;
}
function get(url) {
  return new Promise((resolve, reject) => {
    const go = (u, n) => {
      const req = https.get(u, { timeout: 20000, headers: { 'User-Agent': 'HomeLite-Powercalc' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && n < 4) { res.resume(); return go(new URL(res.headers.location, u).toString(), n + 1); }
        if (res.statusCode !== 200) { res.resume(); return reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { code: res.statusCode })); }
        const ch = []; let len = 0;
        res.on('data', (d) => { len += d.length; if (len > 8e6) { req.destroy(new Error('Antwort zu groß')); return; } ch.push(d); });
        res.on('end', () => resolve(Buffer.concat(ch)));
      });
      req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung'))); req.on('error', reject);
    };
    go(url, 0);
  });
}
const unz = (b) => (b.length > 2 && b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b) : b).toString('utf8');

module.exports = (api) => {
  const cfg = () => api.config() || {};
  const entries = () => api.kv.get('entries') || [];
  const groups = () => api.kv.get('groups') || [];
  const saveEntries = (l) => api.kv.set('entries', l);
  const saveGroups = (l) => api.kv.set('groups', l);
  const tot = (api.kv.get('totals') && typeof api.kv.get('totals') === 'object') ? api.kv.get('totals') : {};   // key -> { kwh, day, today, mon, month }
  const live = new Map();   // key -> { w, state, t, lastW }
  let totDirty = false, pushT = null;
  const push = () => { clearTimeout(pushT); pushT = setTimeout(() => { try { api.emit({ model: model() }); } catch { /* egal */ } }, 400); };
  const stOf = (id) => { const d = api.devices.get(id); return d ? d.state_raw || {} : null; };
  const ownIds = () => new Set(api.devices.list().map((d) => d.id));

  // ---------- Sensoren ----------
  const ensureSensors = (key, name, room) => {
    api.devices.ensure({ key: `${key}:w`, name: `${name} (berechnet)`, type: 'sensor', unit: 'W', room: room || '' });
    api.devices.ensure({ key: `${key}:kwh`, name: `${name} Energie`, type: 'sensor', unit: 'kWh', room: room || '' });
    api.devices.ensure({ key: `${key}:today`, name: `${name} Energie heute`, type: 'sensor', unit: 'kWh', room: room || '' });
  };
  const dropSensors = (key) => { for (const s of ['w', 'kwh', 'today']) { try { api.devices.remove(`${key}:${s}`); } catch { /* egal */ } } delete tot[key]; live.delete(key); totDirty = true; };
  const safeSet = (k, patch) => { try { api.devices.setState(k, patch); } catch { /* Gerät noch nicht angelegt */ } };

  function integrate(key, w, now) {
    const L = live.get(key) || { w: 0, state: 'off', t: now, lastW: w };
    const T = tot[key] || (tot[key] = { kwh: 0, day: dayKey(now), today: 0, mon: dayKey(now).slice(0, 7), month: 0 });
    const dt = Math.min(Math.max(0, now - L.t), 120000) / 3600000;
    const dk = dayKey(now);
    if (T.day !== dk) { T.day = dk; T.today = 0; }
    if (T.mon !== dk.slice(0, 7)) { T.mon = dk.slice(0, 7); T.month = 0; }
    if (dt > 0) { const kwh = ((L.lastW + w) / 2) * dt / 1000; T.kwh += kwh; T.today += kwh; T.month += kwh; totDirty = true; }
    L.t = now; L.lastW = w;
    live.set(key, L);
    return T;
  }
  function publish(key, w, state, T) {
    const L = live.get(key); const changed = !L || L.w !== w || L.state !== state;
    L.w = w; L.state = state;
    if (changed || !L.pub || Date.now() - L.pub > 30000) {
      L.pub = Date.now();
      safeSet(`${key}:w`, { value: r2(w), online: state !== 'offline' });
      safeSet(`${key}:kwh`, { value: r3(T.kwh) });
      safeSet(`${key}:today`, { value: r3(T.today) });
    }
  }
  function updateEntry(e, now = Date.now()) {
    if (e.enabled === false) return;
    const st = e.strategy && e.strategy.type === 'multi' ? {} : stOf(e.dev);
    if (!st && !(e.strategy && e.strategy.type === 'multi')) { const L = live.get('e-' + e.id); if (L && L.state !== 'missing') { publish('e-' + e.id, 0, 'missing', integrate('e-' + e.id, 0, now)); } return; }
    const r = entryPower(e, st, stOf);
    const T = integrate('e-' + e.id, r.w, now);
    publish('e-' + e.id, r.w, r.state, T);
  }
  function updateGroups(now = Date.now()) {
    for (const g of groups()) {
      let w = 0;
      for (const id of g.members || []) { const L = live.get('e-' + id); if (L) w += L.w; }
      const T = integrate('g-' + g.id, w, now);
      publish('g-' + g.id, w, 'on', T);
    }
  }
  function tick() {
    const now = Date.now();
    for (const e of entries()) { try { updateEntry(e, now); } catch (er) { api.log('warn', `${e.name}: ${er.message}`); } }
    updateGroups(now);
    if (totDirty) { api.kv.set('totals', tot); totDirty = false; }
    push();
  }
  const dashIds = () => {
    if (cfg().dashboard === false) return [];
    const out = [];
    for (const e of entries()) { if (e.enabled === false || e.dashboard === false) continue; const d = api.devices.list().find((x) => x.key === `e-${e.id}:w`); if (d) out.push(d.id); }
    return out;
  };
  const syncDash = () => { try { api.energy.setConsumers(dashIds()); } catch (e) { api.log('warn', 'Energie-Dashboard: ' + e.message + ' (HomeLite 1.36.7 oder neuer nötig)'); } };

  // Quellgerät geändert -> sofort neu rechnen
  api.devices.onState((dev) => {
    const own = ownIds(); if (own.has(dev.id)) return;
    const hit = entries().filter((e) => e.dev === dev.id || (e.strategy && e.strategy.type === 'multi' && (e.strategy.items || []).some((i) => i.dev === dev.id)) || (e.strategy && e.strategy.type === 'composite' && (e.strategy.parts || []).some((p) => p.type === 'multi')));
    if (!hit.length) return;
    const now = Date.now();
    for (const e of hit) { try { updateEntry(e, now); } catch { /* egal */ } }
    updateGroups(now);
  });

  // ---------- Eingaben prüfen ----------
  function cleanStrategy(s, depth = 0) {
    s = s || {};
    const t = ['fixed', 'linear', 'multi', 'composite'].includes(s.type) ? s.type : 'fixed';
    if (t === 'fixed') return { type: t, power: Math.max(0, num(s.power)) };
    if (t === 'linear') {
      const o = { type: t, attr: String(s.attr || 'brightness').replace(/[^\w]/g, '').slice(0, 30) || 'brightness' };
      if (Array.isArray(s.points) && s.points.length >= 2) o.points = s.points.slice(0, 60).map((p) => [num(p[0]), Math.max(0, num(p[1]))]).sort((a, b) => a[0] - b[0]);
      else Object.assign(o, { min: Math.max(0, num(s.min)), max: Math.max(0, num(s.max)), attrMin: num(s.attrMin, 0), attrMax: num(s.attrMax, 100) });
      return o;
    }
    if (t === 'multi') return { type: t, items: (Array.isArray(s.items) ? s.items : []).slice(0, 30).map((i) => ({ dev: String(i.dev || ''), power: Math.max(0, num(i.power)) })).filter((i) => i.dev) };
    return { type: t, parts: depth > 0 ? [] : (Array.isArray(s.parts) ? s.parts : []).slice(0, 10).map((p) => cleanStrategy(p, depth + 1)) };
  }
  const nameOk = (s) => String(s || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);

  // ---------- Oberfläche ----------
  const view = (e) => {
    const L = live.get('e-' + e.id) || {}; const T = tot['e-' + e.id] || {};
    return { ...e, w: L.w === undefined ? null : r2(L.w), state: e.enabled === false ? 'aus' : (L.state || ''), today: r3(T.today || 0), month: r3(T.month || 0), kwh: r3(T.kwh || 0), srcName: (api.devices.get(e.dev) || {}).name || '' };
  };
  const gview = (g) => { const L = live.get('g-' + g.id) || {}; const T = tot['g-' + g.id] || {}; return { ...g, w: L.w === undefined ? null : r2(L.w), today: r3(T.today || 0), month: r3(T.month || 0), kwh: r3(T.kwh || 0) }; };
  function model() {
    const own = ownIds(); const price = num(cfg().price, 0);
    const es = entries().map(view); const gs = groups().map(gview);
    return {
      entries: es, groups: gs, price,
      total: { w: r2(es.reduce((a, e) => a + (e.w || 0), 0)), today: r3(es.reduce((a, e) => a + e.today, 0)), month: r3(es.reduce((a, e) => a + e.month, 0)) },
      devices: api.devices.all().filter((d) => !own.has(d.id)).map((d) => ({ id: d.id, name: d.name, room: d.room, type: d.type })).sort((a, b) => (a.room || '').localeCompare(b.room || '') || a.name.localeCompare(b.name)),
    };
  }
  api.route('GET', 'model', () => model());
  api.route('POST', 'entry', ({ body }) => {
    const l = entries(); const old = l.find((x) => x.id === body.id);
    const name = nameOk(body.name); if (!name) throw new Error('Name fehlt');
    const strategy = cleanStrategy(body.strategy);
    if (strategy.type !== 'multi' && !body.dev) throw new Error('Quellgerät wählen');
    if (body.dev && !api.devices.get(body.dev)) throw new Error('Quellgerät nicht gefunden');
    let id = old ? old.id : slug(name) || 'g'; if (!old) { let n = 1; const base = id; while (l.some((x) => x.id === id)) id = `${base}-${++n}`; }
    const e = { id, name, room: String(body.room || '').slice(0, 40), dev: String(body.dev || ''), strategy, standby: Math.max(0, num(body.standby)), multiply: num(body.multiply, 1) || 1, dashboard: body.dashboard !== false, enabled: body.enabled !== false, profile: body.profile ? String(body.profile).slice(0, 100) : (old && old.profile) || '' };
    const i = l.findIndex((x) => x.id === id); if (i >= 0) l[i] = e; else l.push(e);
    saveEntries(l); ensureSensors('e-' + id, name, e.room);
    if (e.enabled === false) { safeSet(`e-${id}:w`, { value: 0 }); live.delete('e-' + id); }
    updateEntry(e); syncDash(); push(); return model();
  });
  api.route('POST', 'entry-delete', ({ body }) => { saveEntries(entries().filter((x) => x.id !== body.id)); dropSensors('e-' + body.id); saveGroups(groups().map((g) => ({ ...g, members: (g.members || []).filter((m) => m !== body.id) }))); syncDash(); return model(); });
  api.route('POST', 'group', ({ body }) => {
    const l = groups(); const name = nameOk(body.name); if (!name) throw new Error('Name fehlt');
    const old = l.find((x) => x.id === body.id); let id = old ? old.id : 'g' + (slug(name) || 'x'); if (!old) { let n = 1; const base = id; while (l.some((x) => x.id === id)) id = `${base}-${++n}`; }
    const valid = new Set(entries().map((e) => e.id));
    const g = { id, name, members: (Array.isArray(body.members) ? body.members : []).filter((m) => valid.has(m)) };
    const i = l.findIndex((x) => x.id === id); if (i >= 0) l[i] = g; else l.push(g);
    saveGroups(l); api.devices.ensure({ key: `g-${id}:w`, name: `${name} Gruppe`, type: 'sensor', unit: 'W' }); api.devices.ensure({ key: `g-${id}:kwh`, name: `${name} Gruppe Energie`, type: 'sensor', unit: 'kWh' }); api.devices.ensure({ key: `g-${id}:today`, name: `${name} Gruppe Energie heute`, type: 'sensor', unit: 'kWh' });
    updateGroups(); push(); return model();
  });
  api.route('POST', 'group-delete', ({ body }) => { saveGroups(groups().filter((x) => x.id !== body.id)); dropSensors('g-' + body.id); return model(); });

  // Bibliothek
  let libIdx = null, libAt = 0;
  async function library() {
    if (libIdx && Date.now() - libAt < 12 * 3600000) return libIdx;
    const f = path.join(api.dataDir, 'library.json');
    try { if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 7 * 86400000) { libIdx = JSON.parse(fs.readFileSync(f, 'utf8')); libAt = Date.now(); return libIdx; } } catch { /* neu laden */ }
    const j = JSON.parse((await get(`${LIB_BASE}/library.json`)).toString('utf8'));
    libIdx = j.manufacturers.map((m) => ({ d: m.dir_name, n: m.full_name || m.name, models: (m.models || []).map((x) => ({ id: x.id, name: x.name || x.id, t: x.device_type || '', s: x.calculation_strategy, sb: x.standby_power, a: (x.aliases || []).slice(0, 4) })) }));
    libAt = Date.now();
    try { fs.mkdirSync(api.dataDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(libIdx)); } catch { /* egal */ }
    return libIdx;
  }
  api.route('POST', 'library', async ({ body }) => {
    const q = String((body && body.q) || '').toLowerCase().trim(); if (q.length < 2) return { results: [] };
    const words = q.split(/\s+/); const out = [];
    for (const m of await library()) for (const x of m.models) {
      const hay = `${m.n} ${x.id} ${x.name} ${x.a.join(' ')} ${x.t}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) { out.push({ m: m.d, mn: m.n, id: x.id, name: x.name, type: x.t, strategy: x.s, standby: x.sb }); if (out.length >= 40) return { results: out }; }
    }
    return { results: out };
  });
  api.route('POST', 'library-import', async ({ body }) => {
    const m = String(body.m || ''), id = String(body.id || ''); if (!m || !id || /\.\./.test(m + id)) throw new Error('Angabe ungültig');
    const base = `${LIB_BASE}/${encodeURIComponent(m)}/${encodeURIComponent(id)}`;
    const model = JSON.parse((await get(`${base}/model.json`)).toString('utf8'));
    const files = {};
    if (model.calculation_strategy === 'lut') for (const f of ['brightness.csv', 'color_temp.csv', 'hs.csv']) { try { files[f] = unz(await get(`${base}/${f}.gz`)); break; } catch { /* nächste Datei */ } }
    const r = strategyFromModel(model, files);
    if (!r) throw new Error('Dieses Profil kann nicht übernommen werden');
    return { name: model.name || id, strategy: r.strategy, standby: r.standby, note: r.note || '', profile: `${m}/${id}` };
  });

  // KI-Werkzeug
  try {
    api.mcp.tool({ name: 'powercalc_status', description: 'Berechnete Verbräuche (Powercalc): Gerät, aktuelle Leistung in W, Energie heute und gesamt in kWh', readOnly: true, inputSchema: { type: 'object', properties: {} },
      run: () => ({ geraete: entries().map((e) => { const v = view(e); return { name: v.name, quelle: v.srcName, watt: v.w, zustand: v.state, kwh_heute: v.today, kwh_monat: v.month }; }), gruppen: groups().map(gview).map((g) => ({ name: g.name, watt: g.w, kwh_heute: g.today })) }) });
  } catch { /* MCP optional */ }

  // Start
  for (const e of entries()) ensureSensors('e-' + e.id, e.name, e.room);
  for (const g of groups()) for (const [s, n, u] of [['w', `${g.name} Gruppe`, 'W'], ['kwh', `${g.name} Gruppe Energie`, 'kWh'], ['today', `${g.name} Gruppe Energie heute`, 'kWh']]) api.devices.ensure({ key: `g-${g.id}:${s}`, name: n, type: 'sensor', unit: u });
  api.after(() => { tick(); syncDash(); }, 1500);
  const sec = () => Math.min(60, Math.max(5, num(cfg().interval, 10)));
  let stopTick = api.timer(tick, sec() * 1000);
  api.onConfig(() => { stopTick(); stopTick = api.timer(tick, sec() * 1000); syncDash(); });
  api.timer(syncDash, 5 * 60000);
  api.timer(() => { if (totDirty) { api.kv.set('totals', tot); totDirty = false; } }, 60000);
  return { stop() { try { api.kv.set('totals', tot); } catch { /* egal */ } }, _test: { entryPower, strategyPower, strategyFromModel, csvPoints, interp } };
};
module.exports._pure = { entryPower, strategyPower, strategyFromModel, csvPoints, interp };

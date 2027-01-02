'use strict';
// Family Locator: Familienortung mit OwnTracks.
// Empfang per Webhook (HTTP-Modus) oder MQTT, optionale Entschlüsselung (libsodium secretbox),
// Sensoren pro Person, Fahrten, Funkloch-Erkennung, Unfall-Abfrage; Positionen gehen weiter an die HomeLite-Anwesenheit.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const nacl = require('./nacl.js');

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
function dist(a1, o1, a2, o2) {
  const dLa = rad(a2 - a1); const dLo = rad(o2 - o1);
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a1)) * Math.cos(rad(a2)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
const slugOf = (n) => (String(n).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x').slice(0, 30);
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const round5 = (x) => Math.round(x * 1e5) / 1e5;

// ---------- OwnTracks-Verschlüsselung ----------
function keyFrom(secret) { const k = Buffer.alloc(32); Buffer.from(String(secret), 'utf8').copy(k, 0, 0, 32); return new Uint8Array(k); }
function decrypt(secret, b64) {
  const raw = Buffer.from(String(b64), 'base64');
  if (raw.length < 24 + 16) return null;
  const out = nacl.secretbox.open(new Uint8Array(raw.subarray(24)), new Uint8Array(raw.subarray(0, 24)), keyFrom(secret));
  if (!out) return null;
  try { return JSON.parse(Buffer.from(out).toString('utf8')); } catch { return null; }
}
function encrypt(secret, obj) {
  const nonce = new Uint8Array(crypto.randomBytes(24));
  const box = nacl.secretbox(new Uint8Array(Buffer.from(JSON.stringify(obj), 'utf8')), nonce, keyFrom(secret));
  return { _type: 'encrypted', data: Buffer.concat([Buffer.from(nonce), Buffer.from(box)]).toString('base64') };
}

module.exports = (api) => {
  const cfg = () => api.config() || {};
  const now = () => Date.now();
  const people = new Map(); // slug -> Zustand
  let trips = [];
  let warnedPlain = false;
  const lastWarn = {};
  const tripsFile = path.join(api.dataDir, 'trips.json');
  const warnOnce = (k, msg, ms = 60000) => { if (!lastWarn[k] || now() - lastWarn[k] > ms) { lastWarn[k] = now(); api.log('warn', msg); } };

  // ---------- Speicher ----------
  try { trips = JSON.parse(fs.readFileSync(tripsFile, 'utf8')); if (!Array.isArray(trips)) trips = []; } catch { trips = []; }
  const saved = api.kv.get('people');
  if (saved && typeof saved === 'object') {
    for (const [slug, p] of Object.entries(saved)) people.set(slug, { ...p, trip: null, crash: null, prev: null, watchUntil: 0 });
  }
  let saveT = null;
  function saveSoon() {
    if (saveT) return;
    saveT = setTimeout(() => {
      saveT = null;
      const o = {};
      for (const [s, p] of people) o[s] = { name: p.name, lat: p.lat, lon: p.lon, acc: p.acc, batt: p.batt, bs: p.bs, vel: p.vel, tst: p.tst, seen: p.seen, status: p.status, user: p.user, device: p.device, conn: p.conn };
      try { api.kv.set('people', o); } catch { /* ignorieren */ }
      try { fs.writeFileSync(tripsFile + '.tmp', JSON.stringify(trips), { mode: 0o600 }); fs.renameSync(tripsFile + '.tmp', tripsFile); } catch (e) { warnOnce('write', 'Fahrten nicht gespeichert: ' + e.message); }
    }, 4000);
  }

  // ---------- Personen ----------
  function mapping() {
    const m = new Map();
    for (const l of String(cfg().people || '').split('\n').map((x) => x.trim()).filter(Boolean)) {
      const i = l.indexOf('=');
      if (i > 0) m.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
    }
    return m;
  }
  function resolve(tid, user, device) {
    const m = mapping();
    const keys = [tid, user && device ? `${user}/${device}` : '', user, device].filter(Boolean).map((x) => String(x).toLowerCase());
    for (const k of keys) if (m.has(k)) return m.get(k);
    return String(tid || user || device || '').trim().slice(0, 40);
  }
  function person(name) {
    const slug = slugOf(name);
    let p = people.get(slug);
    if (!p) {
      p = { name, lat: null, lon: null, acc: null, batt: null, bs: 0, vel: null, tst: 0, seen: 0, status: 'unbekannt', user: '', device: '', conn: '', trip: null, crash: null, prev: null, watchUntil: 0 };
      people.set(slug, p);
    }
    p.name = name;
    return [slug, p];
  }

  // ---------- Status ----------
  function statusOf(p) {
    const c = cfg();
    const t = now();
    if (!p.seen) return 'unbekannt';
    if (t - p.seen > Math.max(2, num(c.noSignalMin, 20)) * 60000) return p.batt != null && p.batt <= num(c.lowBattery, 5) ? 'Akku leer' : 'kein Empfang';
    const v = p.vel == null ? 0 : p.vel;
    if (v >= num(c.movingKmh, 12)) return 'fährt';
    if (v >= num(c.walkingKmh, 3)) return 'geht';
    return 'steht';
  }
  function publishDevices(slug, p) {
    try {
      const room = cfg().room || '';
      const set = (k, name, type, unit, patch) => { api.devices.ensure({ key: `${slug}:${k}`, name: `${p.name} ${name}`, type, unit, room }); api.devices.setState(`${slug}:${k}`, patch); };
      if (p.batt != null) set('battery', 'Akku', 'sensor', '%', { value: p.batt });
      set('status', 'Status', 'sensor', '', { value: p.status });
      set('speed', 'Tempo', 'sensor', 'km/h', { value: Math.round(p.vel || 0) });
      set('driving', 'fährt', 'binary', '', { on: p.status === 'fährt' });
    } catch (e) { warnOnce('dev', 'Geräte: ' + e.message); }
  }
  let emitT = null;
  function view() {
    return [...people].map(([slug, p]) => ({
      id: slug, name: p.name, lat: p.lat, lon: p.lon, acc: p.acc, batt: p.batt, charging: p.bs === 2, vel: p.vel == null ? null : Math.round(p.vel),
      status: p.status, tst: p.tst, seen: p.seen, conn: p.conn, trip: !!p.trip, crash: p.crash ? { since: p.crash.since, state: p.crash.state } : null,
      canWatch: !!p.user && !!api.mqtt.connected(), watching: p.watchUntil > now(),
    }));
  }
  function pushUi() {
    if (emitT) return;
    emitT = setTimeout(() => { emitT = null; api.emit({ people: view() }); }, 800);
  }
  function refresh(slug, p) {
    const old = p.status;
    p.status = statusOf(p);
    if (old !== p.status) api.log('info', `${p.name}: ${p.status}`);
    publishDevices(slug, p);
    pushUi();
    saveSoon();
  }

  // ---------- Weiterleitung an die Anwesenheit ----------
  function forward(obj) {
    const c = cfg();
    if (c.forward === false || !c.geoKey) return;
    const body = JSON.stringify(obj);
    const req = http.request({ host: '127.0.0.1', port: num(c.corePort, 3100), path: '/hook', method: 'POST', timeout: 4000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Key': String(c.geoKey) } }, (res) => {
      res.resume();
      if (res.statusCode >= 400) warnOnce('fwd', `Weiterleitung an die Anwesenheit abgelehnt (HTTP ${res.statusCode}) – Geofence-Schlüssel und Port prüfen`);
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
    req.on('error', (e) => warnOnce('fwd', 'Weiterleitung an die Anwesenheit: ' + e.message));
    req.end(body);
  }

  // ---------- Fahrten ----------
  const geo = new Map();
  async function nameOf(lat, lon) {
    if (!cfg().geocode) return '';
    const k = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (geo.has(k)) return geo.get(k);
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lon}`, { signal: ctl.signal, headers: { 'User-Agent': 'HomeLite-FamilyLocator/1.0' } });
      clearTimeout(to);
      const j = await r.json();
      const a = j.address || {};
      const s = [[a.road, a.house_number].filter(Boolean).join(' '), a.village || a.town || a.city || a.suburb].filter(Boolean).join(', ') || String(j.display_name || '').split(',').slice(0, 2).join(',');
      geo.set(k, s);
      return s;
    } catch { return ''; }
  }

  function tripStep(slug, p, f) {
    const c = cfg();
    const walk = num(c.walkingKmh, 3);
    const moving = f.vel >= walk;
    if (f.acc != null && f.acc > 150) return;
    if (!p.trip) {
      if (!moving) return;
      const from = p.prevPos || { lat: f.lat, lon: f.lon, ts: f.ts };
      p.trip = { start: from.ts, pts: [[from.ts, round5(from.lat), round5(from.lon)]], dist: 0, max: 0, lastMove: f.ts, last: f.ts };
    }
    const t = p.trip;
    const lp = t.pts[t.pts.length - 1];
    const d = dist(lp[1], lp[2], f.lat, f.lon);
    if (d >= 15 || f.ts - lp[0] >= 30000) {
      if (t.pts.length < 4000) t.pts.push([f.ts, round5(f.lat), round5(f.lon)]);
      t.dist += d;
    }
    t.max = Math.max(t.max, f.vel);
    t.last = f.ts;
    if (moving) t.lastMove = f.ts;
    if (f.ts - t.lastMove >= num(c.tripEndMin, 4) * 60000) finishTrip(slug, p);
  }

  function finishTrip(slug, p) {
    const t = p.trip;
    p.trip = null;
    if (!t) return;
    const pts = t.pts;
    const end = pts[pts.length - 1];
    const durS = Math.max(1, Math.round((end[0] - t.start) / 1000));
    if (t.dist < 150 || durS < 30) return; // GPS-Rauschen
    let path2 = pts;
    if (pts.length > 300) { const step = pts.length / 300; path2 = Array.from({ length: 300 }, (_, i) => pts[Math.min(pts.length - 1, Math.floor(i * step))]); path2[299] = end; }
    const trip = {
      id: crypto.randomBytes(5).toString('hex'), person: slug, name: p.name, start: t.start, end: end[0], distM: Math.round(t.dist), durS,
      avgKmh: Math.round((t.dist / durS) * 3.6 * 10) / 10, maxKmh: Math.round(t.max), kind: t.max >= 20 ? 'Fahrt' : 'Weg',
      from: { lat: pts[0][1], lon: pts[0][2], name: '' }, to: { lat: end[1], lon: end[2], name: '' }, path: path2.map((q) => [q[1], q[2]]),
    };
    trips.push(trip);
    const keep = Math.max(1, num(cfg().keepDays, 90)) * 86400000;
    trips = trips.filter((x) => now() - x.end <= keep);
    api.log('info', `${p.name}: ${trip.kind} beendet, ${(trip.distM / 1000).toFixed(1)} km in ${Math.round(durS / 60)} min`);
    saveSoon();
    api.emit({ trips: tripList() });
    Promise.all([nameOf(trip.from.lat, trip.from.lon), nameOf(trip.to.lat, trip.to.lon)]).then(([a, b]) => { trip.from.name = a; trip.to.name = b; saveSoon(); api.emit({ trips: tripList() }); });
  }
  const tripList = () => trips.slice(-60).reverse().map((t) => ({ ...t, path: undefined }));

  // ---------- Unfall-Abfrage ----------
  const mapLink = (lat, lon) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
  function crashCheck(slug, p, f) {
    const c = cfg();
    if (!c.crash || !p.prev || p.crash) return;
    const dt = (f.ts - p.prev.ts) / 1000;
    if (dt < 1 || dt > 15) return;
    const drop = (p.prev.vel - f.vel) / 3.6;
    if (p.prev.vel >= num(c.crashSpeed, 40) && f.vel <= 8 && drop / dt / 9.81 >= num(c.crashG, 0.9)) {
      p.crash = { since: now(), state: 'pruefen', lat: f.lat, lon: f.lon };
      api.log('warn', `${p.name}: starkes Abbremsen von ${Math.round(p.prev.vel)} auf ${Math.round(f.vel)} km/h – Prüfung läuft`);
      api.after(() => crashAsk(slug, p), 20000);
    }
  }
  function crashAsk(slug, p) {
    const cr = p.crash;
    if (!cr || cr.state !== 'pruefen') return;
    if ((p.vel || 0) >= num(cfg().movingKmh, 12)) { p.crash = null; api.log('info', `${p.name}: Weiterfahrt – Unfallverdacht verworfen`); pushUi(); return; }
    cr.state = 'frage';
    const base = String(cfg().baseUrl || '').replace(/\/+$/, '');
    const link = base ? `\nMir geht’s gut: ${base}${api.http.url().path}/ok?p=${slug}` : '\nIn HomeLite auf der Seite „Familie“ bestätigen.';
    api.notify(`Unfall? ${p.name}`, `Starkes Abbremsen erkannt, danach Stillstand.${link}`);
    const wait = Math.max(10, num(cfg().crashWait, 60));
    api.after(() => {
      const c2 = p.crash;
      if (!c2 || c2.state !== 'frage') return;
      c2.state = 'alarm';
      api.notify(`⚠ Keine Antwort von ${p.name}`, `Mögliche Unfallstelle: ${mapLink(c2.lat, c2.lon)}\nDas ersetzt keinen Notruf (112).`);
      api.log('warn', `${p.name}: keine Antwort auf die Unfall-Abfrage`);
      pushUi();
    }, wait * 1000);
    pushUi();
  }
  function crashOk(slug) {
    const p = people.get(slug);
    if (!p || !p.crash) return false;
    p.crash = null;
    api.log('info', `${p.name}: Unfall-Abfrage bestätigt`);
    pushUi();
    return true;
  }

  // ---------- Nachrichten verarbeiten ----------
  function ingest(raw, ctx = {}) {
    let m = raw;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return; } }
    if (!m || typeof m !== 'object') return;
    const secret = cfg().secret;
    if (m._type === 'encrypted') {
      if (!secret) { warnOnce('enc', 'Verschlüsselte Nachricht empfangen, aber kein Schlüssel eingetragen'); return; }
      m = decrypt(secret, m.data);
      if (!m) { warnOnce('dec', 'Nachricht nicht entschlüsselbar – Schlüssel in HomeLite und OwnTracks vergleichen'); return; }
    } else if (secret && !warnedPlain) {
      warnedPlain = true;
      api.log('warn', 'Unverschlüsselte Nachricht trotz eingetragenem Schlüssel – OwnTracks sendet ohne Verschlüsselung');
    }
    const name = resolve(m.tid, ctx.user, ctx.device);
    if (!name) return;
    const [slug, p] = person(name);
    if (ctx.user) { p.user = ctx.user; p.device = ctx.device || p.device; }
    p.seen = now();
    if (m._type === 'location') onLocation(slug, p, m);
    else if (m._type === 'transition') onTransition(slug, p, m);
    else if (m._type === 'lwt') { p.conn = 'offline'; }
    refresh(slug, p);
  }

  function onLocation(slug, p, m) {
    const lat = Number(m.lat); const lon = Number(m.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const ts = m.tst > 0 ? m.tst * 1000 : now();
    if (p.tst && ts < p.tst) return; // gepufferte, ältere Messung
    let vel = Number(m.vel);
    if (!Number.isFinite(vel) || vel < 0) {
      vel = p.prevPos && ts > p.prevPos.ts ? (dist(p.prevPos.lat, p.prevPos.lon, lat, lon) / ((ts - p.prevPos.ts) / 1000)) * 3.6 : 0;
      if (!Number.isFinite(vel) || vel > 250) vel = 0;
    }
    const f = { lat, lon, ts, vel, acc: Number.isFinite(Number(m.acc)) ? Math.round(Number(m.acc)) : null };
    crashCheck(slug, p, f);
    tripStep(slug, p, f);
    p.prev = { ts, vel };
    p.prevPos = { lat, lon, ts };
    Object.assign(p, { lat, lon, acc: f.acc, vel, tst: ts });
    if (m.batt != null && Number.isFinite(Number(m.batt))) p.batt = Math.round(Number(m.batt));
    if (m.bs != null) p.bs = Number(m.bs) || 0;
    if (m.conn) p.conn = String(m.conn);
    if (p.crash && p.crash.state !== 'alarm' && vel >= num(cfg().movingKmh, 12) && p.crash.state === 'frage') { p.crash = null; api.log('info', `${p.name}: Weiterfahrt – Abfrage beendet`); }
    forward({ _type: 'location', person: p.name, lat, lon, acc: f.acc, batt: p.batt, tst: Math.round(ts / 1000) });
  }

  function onTransition(slug, p, m) {
    if (!m.desc || !m.event) return;
    forward({ _type: 'transition', person: p.name, event: m.event, desc: m.desc });
    if (Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lon))) forward({ _type: 'location', person: p.name, lat: Number(m.lat), lon: Number(m.lon), acc: m.acc, tst: m.tst });
  }

  // ---------- Empfang ----------
  api.http.on(async ({ method, sub, query, headers, body }) => {
    const json = (status, o) => ({ status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
    const s = String(sub || '').replace(/^\/+|\/+$/g, '');
    if (s === 'ok') {
      // Erst der Knopf (POST) bestätigt: Link-Vorschauen und Scanner rufen nur per GET auf
      const page = (t) => ({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: `<meta name=viewport content="width=device-width"><body style="font:20px sans-serif;padding:2em">${t}</body>` });
      if (method !== 'POST') return page('<form method="post"><button style="font:inherit;padding:1em 2em">Mir geht es gut</button></form>');
      return page(crashOk(String((query && query.p) || '')) ? '✅ Danke, ist notiert.' : 'Keine offene Abfrage.');
    }
    if (s !== '' && s !== 'owntracks') return json(404, { error: 'unbekannt' });
    if (method === 'GET') return json(200, { ok: true });
    let b = body;
    if (Buffer.isBuffer(b)) b = b.toString('utf8');
    const h = headers || {};
    try { ingest(b, { user: h['x-limit-u'] || '', device: h['x-limit-d'] || '' }); } catch (e) { warnOnce('ingest', 'Nachricht: ' + e.message); }
    return json(200, []);
  });

  let unsub = null;
  function mqttSetup() {
    if (unsub) { try { unsub(); } catch { /* ignorieren */ } unsub = null; }
    if (!cfg().mqtt) return;
    try {
      unsub = api.mqtt.subscribe(String(cfg().mqttTopic || 'owntracks/+/+'), (topic, payload) => {
        const parts = topic.split('/');
        if (parts.length !== 3) return;
        try { ingest(payload, { user: parts[1], device: parts[2] }); } catch (e) { warnOnce('ingest', 'Nachricht: ' + e.message); }
      });
      api.log('info', 'MQTT-Empfang aktiv');
    } catch (e) { api.log('warn', 'MQTT: ' + e.message); }
  }
  mqttSetup();
  let lastMqtt = !!cfg().mqtt + '|' + cfg().mqttTopic;
  api.onConfig((c) => { const k = !!c.mqtt + '|' + c.mqttTopic; if (k !== lastMqtt) { lastMqtt = k; mqttSetup(); } for (const [s, p] of people) refresh(s, p); });

  // Live-Modus: Standort alle 10 s anfordern (nur MQTT)
  function watch(slug, minutes) {
    const p = people.get(slug);
    if (!p) throw new Error('Person unbekannt');
    if (!p.user || !p.device) throw new Error('Live-Modus braucht MQTT und eine schon empfangene Nachricht dieser Person');
    if (!api.mqtt.connected()) throw new Error('MQTT-Broker nicht verbunden');
    p.watchUntil = now() + Math.min(30, Math.max(1, minutes || 5)) * 60000;
    ask(p);
    pushUi();
  }
  function ask(p) {
    const cmd = { _type: 'cmd', action: 'reportLocation' };
    const out = cfg().secret ? encrypt(cfg().secret, cmd) : cmd;
    api.mqtt.publish(`owntracks/${p.user}/${p.device}/cmd`, out, {});
  }

  // ---------- Zeitgeber: Status, Funkloch, Fahrtende, Live-Modus ----------
  api.timer(() => {
    for (const [slug, p] of people) {
      if (p.trip && now() - p.trip.last >= num(cfg().tripEndMin, 4) * 60000 && now() - p.trip.lastMove >= num(cfg().tripEndMin, 4) * 60000) finishTrip(slug, p);
      const old = p.status;
      const st = statusOf(p);
      if (st !== old) refresh(slug, p);
    }
    const keep = Math.max(1, num(cfg().keepDays, 90)) * 86400000;
    const n = trips.length;
    trips = trips.filter((x) => now() - x.end <= keep);
    if (trips.length !== n) saveSoon();
  }, 30000);
  api.timer(() => { for (const [s, p] of people) if (p.watchUntil > now()) { try { ask(p); } catch { /* ignorieren */ } } }, 10000);

  // ---------- Oberfläche ----------
  const state = () => ({ people: view(), trips: tripList(), hook: api.http.url().path, mqtt: !!cfg().mqtt, encrypted: !!cfg().secret, crash: !!cfg().crash });
  api.route('GET', 'state', () => state());
  api.route('GET', 'trip/:id', ({ params }) => { const t = trips.find((x) => x.id === params.id); if (!t) throw new Error('Fahrt nicht gefunden'); return t; });
  api.route('DELETE', 'trip/:id', ({ params }) => { trips = trips.filter((x) => x.id !== params.id); saveSoon(); return { ok: true, trips: tripList() }; });
  api.route('POST', 'crash/:id/ok', ({ params }) => ({ ok: crashOk(params.id) }));
  api.route('POST', 'watch/:id', ({ params, body }) => { watch(params.id, num(body && body.minutes, 5)); return { ok: true }; });
  api.route('POST', 'hook/regenerate', () => ({ path: api.http.regenerate().path }));

  // ---------- KI-Werkzeuge ----------
  api.mcp.tool({
    name: 'familie_status', description: 'Familienortung: Personen mit Ort, Tempo, Akku und Status (fährt, geht, steht, kein Empfang, Akku leer).',
    inputSchema: { type: 'object', properties: {} }, readOnly: true, run: () => ({ personen: view() }),
  });
  api.mcp.tool({
    name: 'familie_fahrten', description: 'Familienortung: letzte Fahrten (Person, Start, Ende, Strecke, Dauer, Tempo).',
    inputSchema: { type: 'object', properties: { person: { type: 'string' }, anzahl: { type: 'number' } } }, readOnly: true,
    run: (a) => ({ fahrten: tripList().filter((t) => !a || !a.person || t.name.toLowerCase() === String(a.person).toLowerCase()).slice(0, Math.min(50, num(a && a.anzahl, 10))) }),
  });

  for (const [s, p] of people) publishDevices(s, p);
  api.log('info', 'Family Locator bereit – Webhook-Adresse steht auf der Seite „Familie“');
  return {
    stop() {
      if (emitT) clearTimeout(emitT);
      if (unsub) { try { unsub(); } catch { /* ignorieren */ } }
      if (saveT) { clearTimeout(saveT); saveT = null; try { fs.writeFileSync(tripsFile, JSON.stringify(trips)); } catch { /* ignorieren */ } }
    },
  };
};

module.exports._test = { decrypt, encrypt, dist };

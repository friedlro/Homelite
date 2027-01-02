'use strict';
// Zigbee direkt (ohne Zigbee2MQTT): ZHA-Kern (Python-Bibliothek „zha“ mit zigpy/bellows + zha-quirks) als Brücke.
// Der Funk-Dongle (z. B. Sonoff Dongle Max, USB oder Netzwerk) wird von diesem Plugin selbst gehalten.
// HomeLite bildet die Entitäten der Geräte ab (Licht, Schalter, Sensoren, Rollos, Thermostate, Tasten …).
const fs = require('fs');
const path = require('path');
const net = require('net');
const dns = require('dns').promises;
const { spawn } = require('child_process');
const readline = require('readline');

const DC = { temperature: 'Temperatur', humidity: 'Feuchte', pressure: 'Luftdruck', illuminance: 'Helligkeit', power: 'Leistung', energy: 'Energie', voltage: 'Spannung', current: 'Strom', battery: 'Batterie', carbon_dioxide: 'CO₂', volatile_organic_compounds: 'VOC', pm25: 'Feinstaub', pm10: 'Feinstaub PM10', moisture: 'Feuchte', power_factor: 'Leistungsfaktor', frequency: 'Frequenz', apparent_power: 'Scheinleistung', distance: 'Abstand', signal_strength: 'Signal', gas: 'Gas', co: 'CO', sound_pressure: 'Lautstärke', atmospheric_pressure: 'Luftdruck' };
const BDC = { motion: 'Bewegung', occupancy: 'Anwesenheit', presence: 'Präsenz', moisture: 'Wasser', smoke: 'Rauch', vibration: 'Vibration', tamper: 'Sabotage', gas: 'Gas', carbon_monoxide: 'CO', battery: 'Batterie schwach', opening: 'Kontakt (an = offen)', door: 'Tür (an = offen)', window: 'Fenster (an = offen)', garage_door: 'Garagentor (an = offen)', lock: 'Verriegelung', problem: 'Störung', heat: 'Hitze', cold: 'Kälte', light: 'Licht', sound: 'Geräusch', running: 'Läuft', safety: 'Sicherheit', connectivity: 'Verbindung', plug: 'Stecker', power: 'Spannung', presence_: 'Präsenz' };
const RADIOS = { ezsp: 'Silicon Labs EZSP/EmberZNet – Sonoff Dongle Max, ZBDongle-E, SkyConnect, ZBT-1/-2, HUSBZB-1, Elelabs', znp: 'Texas Instruments Z-Stack – Sonoff ZBDongle-P, CC2652/CC1352', deconz: 'dresden elektronik – ConBee I/II/III, RaspBee', xbee: 'Digi XBee', zigate: 'ZiGate' };

module.exports = (api) => {
  const cfg = () => api.config() || {};
  const ddir = () => { fs.mkdirSync(api.dataDir, { recursive: true }); return api.dataDir; };
  const vdir = () => path.join(ddir(), 'venv');
  const vpy = () => path.join(vdir(), 'bin', 'python3');

  const devs = new Map();     // ieee -> Info aus der Brücke
  const specs = new Map();    // key -> { ieee, uid, pick, write }
  const events = [], logs = [];
  let st = { state: 'stopped', msg: '', info: {}, since: 0 };
  let proc = null, seq = 1, restartT = null, stopping = false, rl = null;
  const pending = new Map();
  let join = 0;
  let chgBusy = false, pollLast = 0;
  const inst = { busy: false, ok: null, log: [], py: '' };

  const pushEv = (txt) => { events.unshift({ t: Date.now(), txt }); events.length = Math.min(events.length, 40); };
  const pushLog = (level, msg) => { logs.unshift({ t: Date.now(), level, msg }); logs.length = Math.min(logs.length, 60); };
  const names = () => api.kv.get('names') || {};
  const rooms = () => api.kv.get('rooms') || {};
  const links = () => api.kv.get('links') || {};
  const hasVenv = () => fs.existsSync(vpy());

  // ---------- Verbindungsziel ----------
  async function target() {
    const c = cfg();
    if ((c.connection || 'network') === 'usb') {
      const dev = String(c.device || '').trim();
      if (!dev) throw new Error('Kein USB-Gerät eingetragen (z. B. /dev/serial/by-id/usb-…)');
      return { path: dev, ip: '' };
    }
    const host = String(c.host || '').trim();
    if (!host) throw new Error('Keine Adresse des Netzwerk-Dongles eingetragen');
    let ip = host;
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      try { ip = (await dns.lookup(host, { family: 4 })).address; } catch { throw new Error(`„${host}“ lässt sich nicht auflösen – bitte die IP-Adresse eintragen`); }
    }
    return { path: `socket://${ip}:${Number(c.port) || 6638}`, ip };
  }

  // ---------- Brücke (Python) ----------
  const send = (cmd, extra = {}, ms = 60000) => new Promise((resolve, reject) => {
    if (!proc) return reject(new Error('Zigbee-Brücke läuft nicht'));
    const id = seq++;
    const t = setTimeout(() => { pending.delete(id); reject(new Error('Zeitüberschreitung (keine Antwort der Brücke)')); }, ms);
    pending.set(id, { resolve, reject, t });
    proc.stdin.write(JSON.stringify({ id, cmd, ...extra }) + '\n');
  });
  const ask = async (cmd, extra, ms) => { const r = await send(cmd, extra, ms); if (!r.ok) throw new Error(r.error || 'Fehler'); return r; };

  // Übrig gebliebene Brücke einer früheren Plugin-Instanz beenden (hält sonst die einzige Dongle-Verbindung)
  function killStale() {
    try {
      const f = path.join(ddir(), 'bridge.pid'); if (!fs.existsSync(f)) return;
      const pid = Number(fs.readFileSync(f, 'utf8'));
      if (pid > 1 && /bridge\.py/.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')) && fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('zigbee')) { process.kill(pid, 'SIGKILL'); api.log('warn', `Alte Zigbee-Brücke (PID ${pid}) beendet`); }
    } catch { /* Prozess existiert nicht mehr */ }
  }
  let lastHealth = 0, badSince = 0;
  function spawnBridge() {
    if (proc) return;
    killStale();
    const py = hasVenv() ? vpy() : '';
    if (!py) { st = { ...st, state: 'noenv', msg: 'Python-Umgebung fehlt – „Installieren“ drücken' }; push(); return; }
    const p = spawn(py, [path.join(__dirname, 'bridge.py')], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONWARNINGS: 'ignore' } });
    p.stdin.on('error', () => {}); // beendete Brücke: kein Absturz durch EPIPE
    proc = p; stopping = false; lastHealth = Date.now();
    try { fs.writeFileSync(path.join(ddir(), 'bridge.pid'), String(p.pid)); } catch { /* egal */ }
    rl = readline.createInterface({ input: p.stdout });
    rl.on('line', (line) => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.event) return onEvent(m);
      const w = pending.get(m.id); if (!w) return;
      pending.delete(m.id); clearTimeout(w.t); w.resolve(m);
    });
    readline.createInterface({ input: p.stderr }).on('line', (l) => { if (l.trim()) pushLog(/error|exception|traceback/i.test(l) ? 'error' : 'warn', l.slice(0, 300)); });
    p.on('error', (e) => died(e.message));
    p.on('exit', (code) => { if (proc === p) died(`Brücke beendet (Exit ${code})`); });
  }

  function died(msg) {
    proc = null;
    for (const w of pending.values()) { clearTimeout(w.t); w.reject(new Error(msg)); }
    pending.clear();
    for (const k of specs.keys()) setOnline(k, false);
    if (!stopping) { st = { ...st, state: 'error', msg }; pushLog('error', msg); scheduleRestart(30000); }
    push();
  }
  function scheduleRestart(ms) { clearTimeout(restartT); restartT = setTimeout(() => { restartT = null; connect().catch(() => {}); }, ms); }

  async function connect(mismatch) {
    clearTimeout(restartT); restartT = null;
    if (!hasVenv()) { st = { ...st, state: 'noenv', msg: 'Python-Umgebung fehlt – „Installieren“ drücken' }; push(); return; }
    let t;
    try { t = await target(); } catch (e) { st = { ...st, state: 'config', msg: e.message }; push(); return; }
    spawnBridge(); if (!proc) return;
    try { // mitgelieferte Quirks (z. B. Tuya-Radar) in den Quirk-Ordner kopieren
      const src = path.join(__dirname, 'quirks'), dst = path.join(ddir(), 'quirks'); fs.mkdirSync(dst, { recursive: true });
      for (const f of fs.existsSync(src) ? fs.readdirSync(src) : []) if (f.endsWith('.py')) fs.copyFileSync(path.join(src, f), path.join(dst, f));
    } catch (e) { api.log('warn', 'Quirks kopieren: ' + e.message); }
    const c = cfg();
    st = { ...st, state: 'starting', msg: `Verbinde mit ${t.path} …` }; push();
    try {
      await ask('start', { cfg: { path: t.path, baudrate: Number(c.baudrate) || 115200, flow_control: c.flow || '', channel: Number(c.channel) || 15, radio: c.radio || 'ezsp', data_dir: ddir(), ota: c.ota !== false, mismatch: mismatch || '', custom_quirks: path.join(ddir(), 'quirks') } }, 180000);
    } catch (e) {
      if (st.code === 'mismatch') { st = { ...st, state: 'error', msg: e.message }; push(); return; } // wartet auf Entscheidung des Benutzers
      st = { ...st, state: 'error', msg: e.message }; pushLog('error', e.message); push();
      if (proc) { try { await send('stop', {}, 15000); } catch { /* egal */ } }
      scheduleRestart(30000);
    }
  }

  async function shutdown() {
    stopping = true; clearTimeout(restartT); restartT = null;
    const p = proc;
    if (p) { try { await send('stop', {}, 15000); } catch { /* egal */ } try { p.stdin.end(); } catch { /* egal */ } setTimeout(() => { try { p.kill(); } catch { /* egal */ } }, 2000); setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* egal */ } }, 6000); }
    proc = null;
  }

  // ---------- Ereignisse aus der Brücke ----------
  function onEvent(m) {
    switch (m.event) {
      case 'status':
        st = { ...st, state: m.state, msg: m.msg || '', info: m.info || st.info, since: m.state === 'online' ? Date.now() : st.since, code: m.code || '', detail: m.detail || null };
        if (m.state === 'online') { pushEv('Dongle verbunden'); }
        if (m.state === 'error' && m.msg) pushLog('error', m.msg);
        if (m.state !== 'online') for (const k of specs.keys()) setOnline(k, false);
        break;
      case 'devices': { const seen = new Set(); for (const d of m.devices) { seen.add(d.ieee); setDev(d, false); } for (const ieee of [...devs.keys()]) if (!seen.has(ieee)) dropDev(ieee); break; }
      case 'device': setDev(m.device, !!m.new); break;
      case 'join': pushEv(`Gerät meldet sich: ${m.ieee}`); break;
      case 'join_raw': pushEv(`Gerät erkannt: ${m.manufacturer || '?'} ${m.model || '?'}`); break;
      case 'left': case 'removed': { const d = devs.get(m.ieee); pushEv(`„${d ? disp(d) : m.ieee}“ hat das Netz verlassen`); dropDev(m.ieee); break; }
      case 'state': onState(m); break;
      case 'button': onButton(m.ieee, m.uid, m.type, m.attrs); break;
      case 'zha_event': onZhaEvent(m.ieee, m.data || {}); break;
      case 'health': lastHealth = Date.now(); for (const h of m.devices || []) { const d = devs.get(h.ieee); if (!d) continue; const was = d.available; Object.assign(d, { lqi: h.lqi, rssi: h.rssi, available: h.available, last_seen: h.last_seen }); if (was !== h.available) availability(d); lqiState(d); luxState(d, h.lux); } break;
      default: break;
    }
    if (m.event !== 'state') push(); else pushSoon();
  }

  const disp = (d) => names()[d.ieee] || d.name || d.ieee;
  // Raum: manuell gesetzt > Raum eines anderen Werts desselben Geräts > Standardraum
  const roomOf = (d) => {
    if (rooms()[d.ieee]) return rooms()[d.ieee];
    if (api.devices.get) for (const k of new Set([...Object.keys(links()), ...specs.keys()])) { if (!k.startsWith(`zha:${d.ieee}:`)) continue; try { const g = api.devices.get(k); if (g && g.room) return g.room; } catch { /* weiter */ } }
    return cfg().room || '';
  };

  function setOnline(key, on) { try { api.devices.setState(key, { online: on }); } catch { /* noch nicht angelegt */ } }
  function availability(d) { for (const [k, sp] of specs) if (sp.ieee === d.ieee) setOnline(k, d.available !== false); }

  function dropDev(ieee) {
    devs.delete(ieee);
    for (const [k, sp] of [...specs]) if (sp.ieee === ieee) { try { api.devices.remove(k); } catch { /* weg */ } specs.delete(k); }
  }

  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && v !== '' && isFinite(Number(v)) ? Number(v) : null));
  const R = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;


  // ---------- Farbumrechnung (Licht): sRGB <-> CIE-xy, Kelvin <-> Mired ----------
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  function hexToXy(hex) {
    const n = parseInt(String(hex).slice(1), 16), r = lin(((n >> 16) & 255) / 255), g = lin(((n >> 8) & 255) / 255), b = lin((n & 255) / 255);
    const X = 0.4124 * r + 0.3576 * g + 0.1805 * b, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = 0.0193 * r + 0.1192 * g + 0.9505 * b, s = X + Y + Z;
    return s > 0 ? [Math.round(X / s * 10000) / 10000, Math.round(Y / s * 10000) / 10000] : [0.3127, 0.329];
  }
  function xyToHex(x, y) {
    if (!(y > 0)) return null;
    const Y = 1, X = Y / y * x, Z = Y / y * (1 - x - y);
    let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
    const m = Math.max(r, g, b, 1e-9); r = Math.max(0, r / m); g = Math.max(0, g / m); b = Math.max(0, b / m);
    const h2 = (v) => Math.max(0, Math.min(255, Math.round(gam(v) * 255))).toString(16).padStart(2, '0');
    return '#' + h2(r) + h2(g) + h2(b);
  }
  const kToMired = (k) => Math.round(1e6 / Math.max(1000, Number(k)));
  const miredToK = (m) => Math.round(1e6 / Math.max(1, Number(m)) / 50) * 50;

  // Entität -> HomeLite-Gerät(e). Rückgabe: Liste { key, name, type, unit, pick(state), write(action,value) }
  function build(d) {
    const out = [];
    const base = disp(d), room = roomOf(d), eps = new Set((d.entities || []).map((e) => e.endpoint).filter((x) => x != null));
    const multi = eps.size > 1;
    const cnt = {};
    for (const e of d.entities || []) {
      if (e.enabled === false && !(e.platform === 'sensor' && e.device_class === 'illuminance')) continue; // Helligkeit immer anzeigen
      const k = `zha:${d.ieee}:${e.uid}`;
      const ep = multi && e.endpoint != null ? ` ${e.endpoint}` : '';
      const call = (method, args) => ask('call', { ieee: d.ieee, uid: e.uid, method, args: args || {} }, 30000).then((r) => r.state || {}).catch((er) => { throw new Error(er.message); });
      const cat = e.category || '';
      switch (e.platform) {
        case 'light': {
          const modes = (e.color_modes || []).map(String);
          const hasColor = modes.some((x) => ['xy', 'hs', 'rgb', 'rgbw'].includes(x)), hasCt = modes.includes('color_temp') || hasColor;
          const caps = ['brightness']; if (hasColor) caps.push('color'); if (hasCt) caps.push('ct');
          const minM = num(e.min_mireds) || 153, maxM = num(e.max_mireds) || 500;
          const ct = hasCt ? { min: Math.max(1500, miredToK(maxM)), max: Math.min(10000, miredToK(minM)) } : undefined;
          const clampM = (m) => Math.max(minM, Math.min(maxM, m));
          out.push({ key: k, name: base + ep, type: 'light', room, caps, ct,
            pick: (s) => {
              const p = {}; if (s.on !== undefined && s.on !== null) p.on = !!s.on; const b = num(s.brightness); if (b !== null) p.brightness = Math.round(b * 100 / 255);
              if (hasColor && s.color_mode === 'xy' && Array.isArray(s.xy_color) && s.xy_color.length === 2) { const h = xyToHex(Number(s.xy_color[0]), Number(s.xy_color[1])); if (h) { p.color = h; p.ct = null; } }
              else if (hasCt && s.color_mode === 'color_temp' && num(s.color_temp)) { p.ct = miredToK(s.color_temp); p.color = null; }
              return Object.keys(p).length ? p : null;
            },
            write: async (a, v) => {
              if (a === 'toggle') a = (devSt(d.ieee, e.uid) || {}).on ? 'off' : 'on';
              if (a === 'on') { await call('turn_on'); return { on: true }; }
              if (a === 'off') { await call('turn_off'); return { on: false }; }
              if (a === 'brightness') { const p = Math.max(0, Math.min(100, Number(v))); if (p === 0) { await call('turn_off'); return { on: false, brightness: 0 }; } await call('turn_on', { brightness: Math.round(p * 255 / 100) }); return { on: true, brightness: p }; }
              if (a === 'color' && hasColor) { if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error('Farbe als #rrggbb'); await call('turn_on', { xy_color: hexToXy(v) }); return { on: true, color: String(v).toLowerCase(), ct: null }; }
              if (a === 'ct' && hasCt) { const k2 = Number(v); if (!(k2 > 0)) throw new Error('Kelvin erwartet'); const m = clampM(kToMired(k2)); await call('turn_on', { color_temp: m }); return { on: true, ct: miredToK(m), color: null }; }
              if (a === 'color_temp') { await call('turn_on', { color_temp: Math.round(Number(v)) }); return {}; }
              throw new Error('Aktion nicht unterstützt: ' + a);
            } });
          break; }
        case 'switch': case 'siren': case 'fan': case 'valve': {
          if (cat === 'config' || cat === 'diagnostic') break; // z. B. „Kindersicherung“: nur in der Zigbee-Seite
          const isOn = (s) => (s.is_on !== undefined && s.is_on !== null ? !!s.is_on : s.state !== undefined ? s.state === 'on' || s.state === true : undefined);
          const onM = e.platform === 'valve' ? 'open' : 'turn_on', offM = e.platform === 'valve' ? 'close' : 'turn_off';
          out.push({ key: k, name: base + ep + (e.platform === 'siren' ? ' Sirene' : e.platform === 'fan' ? ' Lüfter' : ''), type: 'switch', room,
            pick: (s) => { const v = isOn(s); return v === undefined ? null : { on: v }; },
            write: async (a) => {
              if (a === 'toggle') { const cur = devSt(d.ieee, e.uid); a = isOn(cur || {}) ? 'off' : 'on'; }
              if (a === 'on') { await call(onM); return { on: true }; }
              if (a === 'off') { await call(offM); return { on: false }; }
              throw new Error('Aktion nicht unterstützt: ' + a);
            } });
          break;
        }
        case 'cover':
          out.push({ key: k, name: base + ep, type: 'cover', room,
            pick: (s) => { const p = {}; const pos = num(s.current_position); if (pos !== null) p.position = pos; if (s.is_opening) p.state = 'opening'; else if (s.is_closing) p.state = 'closing'; else if (s.is_closed === true) p.state = 'closed'; else if (s.is_closed === false) p.state = 'open'; return Object.keys(p).length ? p : null; },
            write: async (a, v) => {
              if (a === 'open') { await call('open_cover'); return { state: 'opening' }; }
              if (a === 'close') { await call('close_cover'); return { state: 'closing' }; }
              if (a === 'stop') { await call('stop_cover'); return { state: 'stopped' }; }
              if (a === 'position') { await call('set_cover_position', { position: Math.max(0, Math.min(100, Number(v))) }); return {}; }
              throw new Error('Aktion nicht unterstützt: ' + a);
            } });
          break;
        case 'lock':
          out.push({ key: k, name: base + ep, type: 'lock', room,
            pick: (s) => (s.is_locked === undefined || s.is_locked === null ? null : { state: s.is_locked ? 'locked' : 'unlocked', on: !!s.is_locked }),
            write: async (a) => {
              const lk = a === 'lock' || a === 'on' ? true : a === 'unlock' || a === 'off' ? false : null;
              if (lk === null) throw new Error('Aktion nicht unterstützt: ' + a);
              await call(lk ? 'lock' : 'unlock'); return { state: lk ? 'locked' : 'unlocked', on: lk };
            } });
          break;
        case 'climate':
          out.push({ key: k, name: base + ep, type: 'thermostat', unit: '°C', room,
            pick: (s) => { const p = {}; const c = num(s.current_temperature), t = num(s.target_temperature); if (c !== null) p.current = R(c, 1); if (t !== null) p.setpoint = R(t, 1); return Object.keys(p).length ? p : null; },
            write: async (a, v) => { if (a !== 'setpoint') throw new Error('Aktion nicht unterstützt: ' + a); const t = Number(v); if (!isFinite(t)) throw new Error('Zahl erwartet'); await call('set_temperature', { temperature: t }); return { setpoint: t }; } });
          break;
        case 'sensor': {
          const dc = e.device_class || '';
          if (dc === 'battery') { if (cfg().batteries === false) break; }
          else if (dc === 'signal_strength' || /lqi|rssi/i.test(e.key + e.name)) break; // LQI liefert das Plugin selbst („Verbindung (LQI)“)
          else if (cat === 'diagnostic' && !cfg().diagnostics && dc !== 'illuminance') break;
          else if (cat === 'config') break;
          const label = DC[dc] || e.name || e.key || 'Wert';
          const nm = `${base}${ep} ${label}`;
          cnt[nm] = (cnt[nm] || 0) + 1;
          out.push({ key: k, name: cnt[nm] > 1 ? `${nm} ${cnt[nm]}` : nm, type: 'sensor', unit: e.unit || '', room,
            pick: (s) => { const v = s.native_value; if (v === null || v === undefined) return null; const n = num(v); return { value: n !== null ? R(n) : String(v) }; } });
          break;
        }
        case 'binary_sensor': {
          if (cat === 'config') break;
          if (cat === 'diagnostic' && !cfg().diagnostics && e.device_class !== 'battery') break;
          if (e.device_class === 'battery' && cfg().batteries === false) break;
          const nm = `${base}${ep} ${BDC[e.device_class] || e.name || e.key || 'Binär'}`;
          cnt[nm] = (cnt[nm] || 0) + 1;
          out.push({ key: k, name: cnt[nm] > 1 ? `${nm} ${cnt[nm]}` : nm, type: 'binary', room,
            pick: (s) => (s.is_on === undefined || s.is_on === null ? null : { on: !!s.is_on }) });
          break;
        }
        default: break;
      }
    }
    // Tasten/Fernbedienungen: ein Ereignis-Gerät „Taster“
    if ((d.entities || []).some((e) => e.platform === 'event') || btnSeen.has(d.ieee)) {
      out.push({ key: `zha:${d.ieee}:action`, name: `${base} Taster`, type: 'event', room, pick: null });
    }
    return out;
  }

  const btnSeen = new Set();
  const lastSt = new Map(); // ieee|uid -> state
  const devSt = (ieee, uid) => lastSt.get(ieee + '|' + uid);

  function sync(d) {
    const want = new Set();
    for (const s of build(d)) {
      want.add(s.key);
      try {
        specs.set(s.key, { ...s, ieee: d.ieee, uid: s.key.slice(`zha:${d.ieee}:`.length) });
        const adopt = links()[s.key];
        try { api.devices.ensure(adopt ? { key: s.key, type: s.type, unit: s.unit || '', adopt, caps: s.caps, ct: s.ct } : { key: s.key, name: s.name, room: s.room, type: s.type, unit: s.unit || '', caps: s.caps, ct: s.ct }); }
        catch (er) { if (!adopt) throw er; const l = links(); delete l[s.key]; api.kv.set('links', l); api.log('warn', `Zugeordnetes Gerät für ${s.key} nicht mehr vorhanden: ${er.message}`); api.devices.ensure({ key: s.key, name: s.name, room: s.room, type: s.type, unit: s.unit || '', caps: s.caps, ct: s.ct }); }
        const e = (d.entities || []).find((x) => `zha:${d.ieee}:${x.uid}` === s.key);
        const patch = e && s.pick ? s.pick(e.state || {}) : null;
        api.devices.setState(s.key, { ...(patch || {}), online: d.available !== false });
      } catch (er) { api.log('warn', `Gerät ${s.key}: ${er.message}`); }
    }
    for (const [k, sp] of [...specs]) if (sp.ieee === d.ieee && !want.has(k)) { try { api.devices.remove(k); } catch { /* weg */ } specs.delete(k); }
    for (const e of d.entities || []) lastSt.set(d.ieee + '|' + e.uid, e.state || {});
    for (const e of d.entities || []) rememberCfg(d.ieee, e, e.state);
    lqiState(d);
    luxState(d, d.lux);
  }

  function setDev(d, isNew) {
    const old = devs.get(d.ieee);
    devs.set(d.ieee, { ...(old || {}), ...d });
    if (isNew) pushEv(`Neues Gerät: ${disp(d)} (${d.manufacturer || '?'} ${d.model || '?'})`);
    sync(devs.get(d.ieee));
  }

  // Helligkeit direkt aus dem Cluster 0x0400, wenn ZHA dafür keine eigene Entität anlegt (z. B. Hue-Bewegungsmelder)
  function luxState(d, lux) {
    try {
      if (lux === null || lux === undefined) return;
      d.lux = lux;
      if ((d.entities || []).some((e) => e.platform === 'sensor' && e.device_class === 'illuminance' && specs.has(`zha:${d.ieee}:${e.uid}`))) return;
      const key = `zha:${d.ieee}:lux`;
      if (!specs.has(key)) { specs.set(key, { ieee: d.ieee, uid: 'lux', pick: null }); api.devices.ensure({ key, name: `${disp(d)} Helligkeit`, room: roomOf(d), type: 'sensor', unit: 'lx' }); }
      api.devices.setState(key, { value: lux, online: d.available !== false });
    } catch { /* egal */ }
  }

  function lqiState(d) {
    if (!cfg().linkquality) return;
    const key = `zha:${d.ieee}:lqi`;
    try {
      if (d.lqi === null || d.lqi === undefined) return;
      if (!specs.has(key)) { specs.set(key, { ieee: d.ieee, uid: 'lqi', pick: null }); api.devices.ensure({ key, name: `${disp(d)} Verbindung (LQI)`, room: roomOf(d), type: 'sensor', unit: '' }); }
      api.devices.setState(key, { value: d.lqi, online: d.available !== false });
    } catch { /* egal */ }
  }

  // Einstellungswerte (Zahl/Auswahl) dauerhaft merken: nach Neustart zeigt die Seite sonst Standardwerte, wenn ZHA noch nichts liefert
  const cfgKey = (ieee, uid) => ieee + '|' + uid;
  const cfgField = (e) => (e.platform === 'number' ? 'native_value' : e.platform === 'select' ? 'current_option' : null);
  let cfgTimer = null; const cfgPending = {};
  function rememberCfg(ieee, e, st) {
    const f = cfgField(e); if (!f || !st || st[f] == null) return;
    const all = api.kv.get('cfgvals') || {}; const k = cfgKey(ieee, e.uid);
    if (all[k] === st[f] || cfgPending[k] === st[f]) return;
    cfgPending[k] = st[f];
    if (!cfgTimer) cfgTimer = setTimeout(() => { cfgTimer = null; const a = api.kv.get('cfgvals') || {}; Object.assign(a, cfgPending); for (const x of Object.keys(cfgPending)) delete cfgPending[x]; api.kv.set('cfgvals', a); }, 3000);
  }
  function withCfg(ieee, e) {
    const f = cfgField(e); if (!f) return e.state;
    const st = e.state || {}; if (st[f] != null) return st;
    const v = (api.kv.get('cfgvals') || {})[cfgKey(ieee, e.uid)];
    return v == null ? st : { ...st, [f]: v, gespeichert: true };
  }

  function onState(m) {
    lastSt.set(m.ieee + '|' + m.uid, m.state || {});
    { const d0 = devs.get(m.ieee); const e0 = d0 && (d0.entities || []).find((x) => x.uid === m.uid); if (e0) rememberCfg(m.ieee, e0, m.state); }
    const d = devs.get(m.ieee); if (d) { const e = (d.entities || []).find((x) => x.uid === m.uid); if (e) e.state = m.state; }
    const key = `zha:${m.ieee}:${m.uid}`, sp = specs.get(key);
    if (!sp || !sp.pick) return;
    const p = sp.pick(m.state || {});
    if (!p) return;
    const av = m.state && m.state.available;
    try { api.devices.setState(key, { ...p, online: av === false ? false : true }); } catch { /* noch nicht angelegt */ }
  }

  const evVal = (type, attrs) => { const n = attrs && (attrs.press_count || attrs.count); return n ? `${type}_${n}` : String(type); };
  function fireButton(ieee, value) {
    const key = `zha:${ieee}:action`;
    if (!specs.has(key)) { const d = devs.get(ieee); if (!d) return; btnSeen.add(ieee); sync(d); }
    try { api.devices.setState(key, { value: String(value), online: true }); } catch { /* egal */ }
    const d = devs.get(ieee); pushEv(`${d ? disp(d) : ieee}: ${value}`);
  }
  function onButton(ieee, uid, type, attrs) {
    const d = devs.get(ieee); const e = d && (d.entities || []).find((x) => x.uid === uid);
    const nm = e && e.name && e.name !== 'button' ? String(e.name).toLowerCase().replace(/\s+/g, '_') + '_' : '';
    fireButton(ieee, nm + evVal(type, attrs));
  }
  function onZhaEvent(ieee, data) {
    const cmd = data.command || data.cluster_command; if (!cmd) return;
    const args = Array.isArray(data.args) ? data.args : data.args && typeof data.args === 'object' ? Object.values(data.args) : [];
    const val = [cmd, data.endpoint_id ? `ep${data.endpoint_id}` : '', args.length && args.every((x) => typeof x !== 'object') ? args.join('_') : ''].filter(Boolean).join('_');
    fireButton(ieee, val);
  }

  api.devices.onCommand(async (dev, action, value) => {
    const sp = specs.get(dev.key);
    if (!sp || !sp.write) throw new Error('Gerät nicht steuerbar');
    if (st.state !== 'online') throw new Error('Zigbee-Dongle ist nicht verbunden');
    return (await sp.write(action, value)) || {};
  });

  // ---------- Modell für die Seite ----------
  function model() {
    const c = cfg();
    const list = [...devs.values()].map((d) => ({
      ieee: d.ieee, nwk: d.nwk, name: disp(d), orig: d.name, room: roomOf(d), manufacturer: d.manufacturer, model: d.model, quirk: d.quirk, type: d.type, power: d.power, mains: d.mains,
      lqi: d.lqi, rssi: d.rssi, available: d.available !== false, last_seen: d.last_seen, sw: d.sw, endpoints: d.endpoints || [],
      battery: (() => { const e = (d.entities || []).find((x) => x.platform === 'sensor' && x.device_class === 'battery'); const v = e && e.state ? num(e.state.native_value) : null; return v; })(),
      entities: (d.entities || []).map((e) => ({ uid: e.uid, platform: e.platform, name: e.name || e.key, device_class: e.device_class, category: e.category, unit: e.unit, options: e.options, min: e.min, max: e.max, step: e.step, state: withCfg(d.ieee, e),
        mapped: specs.has(`zha:${d.ieee}:${e.uid}`), htype: (specs.get(`zha:${d.ieee}:${e.uid}`) || {}).type || '', linked: !!links()[`zha:${d.ieee}:${e.uid}`] })),
    })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return {
      status: st.state, code: st.code || '', detail: st.detail || null, msg: st.msg, info: st.info, since: st.since, join, devices: list, events: events.slice(0, 20), logs: logs.slice(0, 30),
      conn: { connection: c.connection || 'network', host: c.host || '', port: Number(c.port) || 6638, device: c.device || '', radio: c.radio || 'ezsp', channel: Number(c.channel) || 15, baudrate: Number(c.baudrate) || 115200, flow: c.flow || '' },
      env: { ready: hasVenv(), busy: inst.busy, ok: inst.ok, log: inst.log.slice(-40) }, chg: chgBusy,
    };
  }
  const push = () => { try { api.emit({ model: model() }); } catch { /* egal */ } };
  let soonT = null;
  function pushSoon() { if (soonT) return; soonT = setTimeout(() => { soonT = null; push(); }, 700); } // Live-Anzeige: höchstens ca. 1× pro Sekunde

  // ---------- Installation der Python-Umgebung ----------
  const run = (cmd, args, opts = {}) => new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    const out = [];
    const take = (b) => { for (const l of String(b).split(/\r?\n/)) if (l.trim()) { inst.log.push(l.slice(0, 200)); out.push(l); } if (inst.log.length > 200) inst.log.splice(0, inst.log.length - 200); push(); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('error', (e) => { inst.log.push(`${cmd}: ${e.message}`); resolve({ code: 127, out }); });
    p.on('exit', (code) => resolve({ code, out }));
  });
  async function install() {
    if (inst.busy) throw new Error('Installation läuft schon');
    inst.busy = true; inst.ok = null; inst.log = []; push();
    (async () => {
      try {
        await shutdown();
        const sys = String(cfg().python || '').trim() || (() => { for (const n of ['python3.13', 'python3.12', 'python3']) { try { require('child_process').execFileSync(n, ['--version'], { stdio: 'ignore' }); return n; } catch { /* nächster */ } } return 'python3'; })();
        const v = await run(sys, ['-c', 'import sys;print(sys.version.split()[0]);sys.exit(0 if sys.version_info>=(3,12) else 3)']);
        if (v.code !== 0) throw new Error(v.code === 3 ? `Python ${v.out[0] || '?'} ist zu alt – ZHA braucht Python 3.12 oder neuer (im Plugin „Python-Programm“ angeben)` : `Python („${sys}“) nicht gefunden`);
        inst.log.push(`Python ${v.out[0]} ✔`); push();
        if (!hasVenv()) { const r = await run(sys, ['-m', 'venv', vdir()]); if (r.code !== 0) throw new Error('venv konnte nicht angelegt werden (Paket python3-venv installiert?)'); }
        const pip = [vpy(), '-m', 'pip', '--disable-pip-version-check'];
        const r1 = await run(pip[0], [...pip.slice(1), 'install', '--upgrade', 'pip', 'wheel']); if (r1.code !== 0) throw new Error('pip nicht aktualisierbar');
        const r2 = await run(pip[0], [...pip.slice(1), 'install', '--upgrade', 'zigpy==2.5.3', 'bellows==1.3.1', 'zha==2.6.0', 'zha-quirks==2.6.0']);
        if (r2.code !== 0) throw new Error('Installation der Pakete fehlgeschlagen (Internetzugang des Servers für pypi.org nötig)');
        const r3 = await run(vpy(), ['-c', 'import zha, zhaquirks, bellows, zigpy;print("OK")']); if (r3.code !== 0) throw new Error('Pakete lassen sich nicht importieren');
        inst.ok = true; inst.log.push('Fertig ✔'); pushEv('Python-Umgebung installiert/aktualisiert');
        connect().catch(() => {});
      } catch (e) { inst.ok = false; inst.log.push('FEHLER: ' + e.message); pushLog('error', e.message); }
      finally { inst.busy = false; push(); }
    })();
    return { ok: true };
  }

  // ---------- Backup (zigpy „open coordinator backup“-JSON) und Restore ----------
  const bdir = () => { const d = path.join(ddir(), 'backups'); fs.mkdirSync(d, { recursive: true }); return d; };
  const okName = (n) => /^zigbee-backup-[\w-]+\.json$/.test(String(n || ''));
  const stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
  const listBackups = () => { try { return fs.readdirSync(bdir()).filter(okName).map((n) => { const s = fs.statSync(path.join(bdir(), n)); return { name: n, size: s.size, t: s.mtimeMs, note: /-auto\.json$/.test(n) ? 'automatisch' : /-import\.json$/.test(n) ? 'hochgeladen' : /-vor-restore\.json$/.test(n) ? 'vor Restore' : /-z2m\.json$/.test(n) ? 'aus Zigbee2MQTT' : '' }; }).sort((a, b) => b.t - a.t); } catch { return []; } };
  const pruneBackups = () => { const keep = Math.max(1, Number(cfg().backupKeep) || 14); for (const b of listBackups().slice(keep)) { try { fs.unlinkSync(path.join(bdir(), b.name)); } catch { /* egal */ } } };
  async function makeBackup(tag) {
    if (st.state !== 'online') throw new Error('Dongle nicht verbunden – kein Backup möglich');
    const r = await ask('backup', {}, 60000);
    const name = `zigbee-backup-${stamp()}${tag ? '-' + tag : ''}.json`;
    fs.writeFileSync(path.join(bdir(), name), JSON.stringify(r.data, null, 1), { mode: 0o600 });
    pruneBackups(); pushEv(`Backup erstellt: ${name}`); push(); return name;
  }
  const looksOk = (j) => j && typeof j === 'object' && j.network_key && j.pan_id && j.extended_pan_id && j.coordinator_ieee;
  api.route('GET', 'backups', () => ({ backups: listBackups(), auto: cfg().autoBackup !== false, last: api.kv.get('lastAutoBackup') || 0 }));
  api.route('POST', 'backup', async () => ({ name: await makeBackup(''), backups: listBackups() }));
  api.route('GET', 'backup/:name', ({ params }) => { if (!okName(params.name)) throw new Error('Name ungültig'); const f = path.join(bdir(), params.name); if (!fs.existsSync(f)) throw new Error('Backup nicht gefunden'); return { filename: params.name, content: fs.readFileSync(f, 'utf8') }; });
  api.route('DELETE', 'backup/:name', ({ params }) => { if (!okName(params.name)) throw new Error('Name ungültig'); try { fs.unlinkSync(path.join(bdir(), params.name)); } catch { /* egal */ } return { backups: listBackups() }; });
  api.route('POST', 'backup-upload', ({ body }) => {
    let j; try { j = JSON.parse(String(body && body.content || '')); } catch { throw new Error('Keine gültige JSON-Datei'); }
    if (!looksOk(j)) throw new Error('Die Datei sieht nicht wie ein Zigbee-Netzwerk-Backup aus (Open-Coordinator-Backup)');
    j.metadata = { version: 1, format: 'zigpy/open-coordinator-backup', internal: {}, ...(j.metadata || {}) }; if (!j.metadata.source) j.metadata.source = 'import';
    fs.writeFileSync(path.join(bdir(), `zigbee-backup-${stamp()}-import.json`), JSON.stringify(j, null, 1), { mode: 0o600 });
    return { backups: listBackups() };
  });
  // Restore: schreibt Netzwerkschlüssel, PAN-ID, Kanal und Koordinator-IEEE auf den (neuen) Dongle. Danach Neustart der Brücke.
  api.route('POST', 'restore/:name', async ({ params }) => {
    if (!okName(params.name)) throw new Error('Name ungültig');
    const f = path.join(bdir(), params.name); if (!fs.existsSync(f)) throw new Error('Backup nicht gefunden');
    if (st.state !== 'online') throw new Error('Dongle nicht verbunden – erst verbinden, dann einspielen');
    const data = JSON.parse(fs.readFileSync(f, 'utf8'));
    try { await makeBackup('vor-restore'); } catch { /* weiter */ }
    await ask('restore', { data }, 120000);
    pushEv(`Backup ${params.name} eingespielt – Brücke wird neu gestartet`);
    await shutdown(); setTimeout(() => connect().catch(() => {}), 1500); push();
    return { ok: true };
  });

  // ---------- Zigbee2MQTT-Backup einlesen, Datenbank zurücksetzen ----------
  const zlib = require('zlib');
  function unzip(buf) { // minimaler ZIP-Leser (Store/Deflate) über das zentrale Verzeichnis
    let e = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Keine gültige ZIP-Datei');
    const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
    for (let k = 0; k < Math.min(n, 2000); k++) {
      if (buf.readUInt32LE(p) !== 0x02014b50) break;
      const meth = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl).replace(/^\.?\//, '');
      const lh = off, dstart = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28), raw = buf.subarray(dstart, dstart + csz);
      if (/(^|\/)(coordinator_backup\.json|configuration\.yaml|database\.db)$/.test(name) && !name.endsWith('/')) out[name.split('/').pop()] = meth === 0 ? raw : meth === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 50e6 }) : null;
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  const colon = (hex) => String(hex).replace(/^0x/i, '').toLowerCase().padStart(16, '0').match(/../g).join(':');
  function z2mNames(files) { // ieee -> Name aus configuration.yaml (Abschnitt devices) bzw. database.db
    const out = {};
    const yaml = files['configuration.yaml'] ? files['configuration.yaml'].toString('utf8') : '';
    let cur = null, inDev = false;
    for (const line of yaml.split(/\r?\n/)) {
      if (/^\S/.test(line)) { inDev = /^devices:/.test(line); cur = null; continue; }
      if (!inDev) continue;
      let m = /^\s{1,4}['"]?(0x[0-9a-fA-F]{16})['"]?:\s*$/.exec(line); if (m) { cur = colon(m[1]); continue; }
      m = /^\s+friendly_name:\s*(.+?)\s*$/.exec(line); if (m && cur) out[cur] = m[1].replace(/^['"]|['"]$/g, '');
    }
    return out;
  }
  api.route('POST', 'import-z2m', ({ body }) => {
    const buf = Buffer.from(String(body && body.b64 || ''), 'base64');
    let files; try { files = unzip(buf); } catch (e) { throw new Error(e.message); }
    if (!files['coordinator_backup.json']) throw new Error('In der ZIP-Datei fehlt coordinator_backup.json – ist es ein Zigbee2MQTT-Backup (Backup-Knopf der Zigbee2MQTT-Oberfläche, oder der Ordner „data“ als ZIP)?');
    let j; try { j = JSON.parse(files['coordinator_backup.json'].toString('utf8')); } catch { throw new Error('coordinator_backup.json ist nicht lesbar'); }
    if (!looksOk(j)) throw new Error('coordinator_backup.json enthält kein vollständiges Netz (Netzwerkschlüssel/PAN-ID fehlen)');
    j.metadata = { version: 1, format: 'zigpy/open-coordinator-backup', internal: {}, ...(j.metadata || {}) }; if (!j.metadata.source) j.metadata.source = 'zigbee2mqtt';
    const name = `zigbee-backup-${stamp()}-z2m.json`; fs.writeFileSync(path.join(bdir(), name), JSON.stringify(j, null, 1), { mode: 0o600 });
    const nm = z2mNames(files); const have = names(); let adopted = 0; for (const [ieee, n] of Object.entries(nm)) if (!have[ieee]) { have[ieee] = n; adopted++; }
    if (adopted) api.kv.set('names', have);
    const devsInBackup = Array.isArray(j.devices) ? j.devices.length : 0;
    pushEv(`Zigbee2MQTT-Backup eingelesen (${Object.keys(nm).length} Gerätenamen)`); push();
    return { name, backups: listBackups(), channel: j.channel, pan_id: j.pan_id, coordinator_ieee: j.coordinator_ieee, names: Object.keys(nm).length, devices: devsInBackup };
  });
  api.route('POST', 'dbreset', async () => {
    await shutdown();
    const f = path.join(ddir(), 'zigbee.db'); let moved = '';
    if (fs.existsSync(f)) { moved = `zigbee.db.bak-${stamp()}`; fs.renameSync(f, path.join(ddir(), moved)); }
    for (const x of ['zigbee.db-wal', 'zigbee.db-shm']) { try { fs.unlinkSync(path.join(ddir(), x)); } catch { /* egal */ } }
    devs.clear(); for (const k of specs.keys()) setOnline(k, false);
    lastSt.clear(); st = { ...st, state: 'stopped', code: '', detail: null, msg: 'Datenbank zurückgesetzt' };
    pushEv(`Datenbank zurückgesetzt${moved ? ' (alte: ' + moved + ')' : ''}`); push();
    connect().catch(() => {}); return { ok: true, moved };
  });
  api.timer(async () => {
    if (cfg().autoBackup === false || st.state !== 'online') return;
    if (Date.now() - (api.kv.get('lastAutoBackup') || 0) < 23.5 * 3600 * 1000) return;
    try { await makeBackup('auto'); api.kv.set('lastAutoBackup', Date.now()); } catch (e) { api.log('warn', 'Auto-Backup: ' + e.message); }
  }, 10 * 60 * 1000);

  // ---------- Routen ----------
  const tcpOpen = (ip, port, ms) => new Promise((res) => { const c = net.connect({ host: ip, port, timeout: ms }); c.once('connect', () => { c.destroy(); res(true); }); c.once('timeout', () => { c.destroy(); res(false); }); c.once('error', () => res(false)); });
  api.route('GET', 'model', () => model());
  api.route('POST', 'install', () => install());
  api.route('POST', 'start', async () => { await shutdown(); connect().catch(() => {}); return { ok: true }; });
  api.route('POST', 'mismatch', async ({ body }) => {
    const mode = String(body && body.mode || '');
    if (!['adopt', 'restore'].includes(mode)) throw new Error('Modus ungültig');
    if (st.code !== 'mismatch') throw new Error('Es liegt kein Netz-Konflikt vor');
    pushEv(mode === 'adopt' ? 'Netz des Dongles wird übernommen (alte Datenbank beiseitegelegt)' : 'Altes Netz wird auf den Dongle zurückgeschrieben');
    st = { ...st, code: '', detail: null }; // Brücke bleibt am Leben (hält das alte Netz im Speicher)
    connect(mode).catch(() => {}); return { ok: true };
  });
  api.route('POST', 'stop', async () => { await shutdown(); st = { ...st, state: 'stopped', msg: 'Angehalten' }; for (const k of specs.keys()) setOnline(k, false); push(); return { ok: true }; });
  api.route('POST', 'test', async ({ body }) => {
    if (st.state === 'online' || st.state === 'starting') return { ok: false, msg: 'Der Dongle wird gerade vom Plugin gehalten (Verbindung steht schon bzw. wird aufgebaut) – ein zweiter Test würde stören.' };
    const host = String(body && body.host || cfg().host || '').trim(), port = Number(body && body.port || cfg().port) || 6638;
    if (!host) return { ok: false, msg: 'Keine Adresse eingetragen' };
    let ip = host; if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) { try { ip = (await dns.lookup(host, { family: 4 })).address; } catch { return { ok: false, msg: `„${host}“ lässt sich auf diesem Server nicht auflösen – IP-Adresse verwenden.` }; } }
    const ok = await tcpOpen(ip, port, 2500);
    return { ok, msg: ok ? `Port ${port} auf ${ip} antwortet. Für die Zigbee-Verbindung muss der Dongle im Modus „Zigbee Coordinator (TCP)“ laufen; es darf nur eine Verbindung bestehen.` : `Port ${port} auf ${ip} antwortet nicht – Dongle, Netzwerk und Betriebsmodus prüfen.` };
  });
  api.route('POST', 'permit', async ({ body }) => {
    const t = Math.max(0, Math.min(254, Number(body && body.time) || 0));
    await ask('permit', { time: t }, 20000);
    join = t ? Date.now() + t * 1000 : 0; if (t) pushEv(`Anlernen für ${t} s geöffnet`); push();
    return { ok: true };
  });
  // Bestehendes HomeLite-Gerät (z. B. von Zigbee2MQTT) diesem Zigbee-Gerät zuordnen: ID, Name, Raum und Automationen bleiben
  api.route('POST', 'adopt', async ({ body }) => {
    const d = devs.get(String(body.ieee || '')); if (!d) throw new Error('Gerät unbekannt');
    const key = `zha:${d.ieee}:${String(body.uid || '')}`; const sp = specs.get(key); if (!sp) throw new Error('Diese Entität ist kein HomeLite-Gerät');
    const target = String(body.deviceId || '');
    if (!target) { const l = links(); delete l[key]; api.kv.set('links', l); push(); return { ok: true }; }
    const l = links(); l[key] = target; api.kv.set('links', l);
    // ein schon angelegtes eigenes Gerät (Doppelgänger) entfernen, damit das alte Gerät übernommen werden kann
    try { api.devices.remove(key); } catch { /* war nicht angelegt */ }
    try { sync(d); } catch (e) { throw new Error(e.message); }
    push(); return { ok: true };
  });
  api.route('POST', 'rename', ({ body }) => {
    const ieee = String(body.ieee || ''), to = String(body.name || '').trim(); const d = devs.get(ieee); if (!d) throw new Error('Gerät unbekannt');
    if (!to || to.length > 80) throw new Error('Name ungültig');
    const n = names(); n[ieee] = to; api.kv.set('names', n);
    if (body.room !== undefined) { const r = rooms(); r[ieee] = String(body.room || '').trim(); api.kv.set('rooms', r); }
    sync(d); push(); return { ok: true, note: 'Bereits angelegte HomeLite-Geräte behalten ihren Namen; ihn in den Geräten von HomeLite ändern.' };
  });
  api.route('POST', 'remove', async ({ body }) => { await ask('remove', { ieee: String(body.ieee || '') }, 40000); return { ok: true }; });
  api.route('POST', 'reinterview', async ({ body }) => { await ask('reinterview', { ieee: String(body.ieee || '') }, 120000); return { ok: true }; });
  api.route('POST', 'poll', async ({ body }) => { const r = await ask('poll', { ieee: String(body.ieee || '') }, 120000); push(); return { ok: true, polled: r.polled, failed: r.failed, skipped: r.skipped }; });
  api.route('POST', 'pollall', async () => { if (st.state !== 'online') throw new Error('Dongle nicht verbunden'); const r = await ask('poll', {}, 180000); push(); return { ok: true, polled: r.polled, failed: r.failed, skipped: r.skipped }; });
  // zyklische Abfrage netzbetriebener Geräte (optional, Minuten; 0 = aus)
  api.timer(async () => {
    const mins = Number(cfg().pollMinutes) || 0; if (!mins || st.state !== 'online') return;
    if (Date.now() - (pollLast || 0) < mins * 60000 - 5000) return;
    pollLast = Date.now(); try { await ask('poll', {}, 180000); } catch (e) { api.log('warn', 'Abfrage: ' + e.message); }
  }, 30000);
  // Konfigurations-Entitäten (number/select/button …) direkt aus der Seite
  api.route('POST', 'entity', async ({ body }) => {
    const d = devs.get(String(body.ieee || '')); if (!d) throw new Error('Gerät unbekannt');
    const e = (d.entities || []).find((x) => x.uid === body.uid); if (!e) throw new Error('Entität unbekannt');
    const map = { number: ['set_native_value', (v) => ({ value: Number(v) })], select: ['select_option', (v) => ({ option: String(v) })], button: ['press', () => ({})], switch: [body.value ? 'turn_on' : 'turn_off', () => ({})] };
    const m = map[e.platform]; if (!m) throw new Error('Diese Entität ist hier nicht bedienbar');
    const r = await ask('call', { ieee: d.ieee, uid: e.uid, method: m[0], args: m[1](body.value) }, 30000);
    if (r.state) onState({ ieee: d.ieee, uid: e.uid, state: r.state });
    push(); return { ok: true };
  });
  api.route('POST', 'channel', async ({ body }) => {
    const ch = Number(body && body.channel); if (!(ch >= 11 && ch <= 26)) throw new Error('Kanal 11 bis 26');
    if (st.state !== 'online') throw new Error('Dongle nicht verbunden');
    if (chgBusy) throw new Error('Kanalwechsel läuft schon');
    chgBusy = true; push();
    try { await makeBackup('vor-kanalwechsel').catch(() => {}); const r = await ask('set_channel', { channel: ch }, 120000); st.info = r.info || st.info; pushEv(`Funkkanal auf ${ch} gewechselt`); return { ok: true, info: st.info }; }
    finally { chgBusy = false; push(); }
  });
  api.route('POST', 'mesh', async ({ body }) => { if (st.state !== 'online') throw new Error('Dongle nicht verbunden'); const r = await ask('mesh', { refresh: !!(body && body.refresh) }, 200000); return { coord: r.coord, links: r.links }; });
  api.route('POST', 'scan', async () => { if (st.state !== 'online') throw new Error('Dongle nicht verbunden'); const r = await ask('scan', {}, 120000); return { scan: r.scan }; });
  api.route('POST', 'saveconn', ({ body }) => {
    // Verbindungsdaten werden über die Plugin-Einstellungen gespeichert; diese Route löst nur den Neuverbindungsversuch aus
    return shutdown().then(() => { connect().catch(() => {}); return { ok: true }; });
  });

  api.onConfig && api.onConfig(() => { shutdown().then(() => connect().catch(() => {})); });

  try {
    api.mcp.tool({ name: 'zha_geraete', description: 'Zigbee-Geräte (direkt, ZHA): Name, Hersteller, Modell, Erreichbarkeit, Batterie, Verbindungsqualität', readOnly: true, inputSchema: { type: 'object', properties: {} }, run: () => model().devices.map((d) => ({ name: d.name, ieee: d.ieee, hersteller: d.manufacturer, modell: d.model, erreichbar: d.available, batterie: d.battery, lqi: d.lqi })) });
    api.mcp.tool({ name: 'zha_abfragen', description: 'Zigbee-Geräte (direkt, ZHA) jetzt live abfragen: liest die aktuellen Werte netzbetriebener Geräte direkt aus (Batteriegeräte schlafen und melden sich selbst)', control: true, inputSchema: { type: 'object', properties: {} }, run: async () => { if (st.state !== 'online') throw new Error('Dongle nicht verbunden'); const r = await ask('poll', {}, 180000); return { abgefragt: r.polled, fehlgeschlagen: r.failed, uebersprungen: r.skipped }; } });
    api.mcp.tool({ name: 'zha_anlernen', description: 'Zigbee-Anlernmodus (direkt, ZHA) für N Sekunden öffnen (0 = schließen, max. 254)', control: true, inputSchema: { type: 'object', properties: { sekunden: { type: 'number' } }, required: ['sekunden'] }, run: async ({ sekunden }) => { const t = Math.max(0, Math.min(254, Number(sekunden) || 0)); await ask('permit', { time: t }, 20000); join = t ? Date.now() + t * 1000 : 0; push(); return { ok: true }; } });
  } catch { /* MCP nicht verfügbar */ }

  api.after(() => { connect().catch((e) => api.log('warn', e.message)); }, 1500);
  // Gesundheitsprüfung für den HomeLite-Wächter: Brücke läuft, Dongle verbunden, Lebenszeichen vorhanden
  function health() {
    if (st.state === 'noenv' || st.state === 'config') return { ok: true, msg: st.msg }; // Benutzer muss eingreifen – Neustart hilft nicht
    if (st.state === 'error' || st.state === 'starting' || !proc) { badSince = badSince || Date.now(); return Date.now() - badSince > 5 * 60e3 ? { ok: false, msg: `Zigbee-Brücke: ${st.msg || st.state}` } : { ok: true }; }
    badSince = 0;
    if (lastHealth && Date.now() - lastHealth > 10 * 60e3) return { ok: false, msg: 'Zigbee-Brücke meldet sich seit über 10 min nicht' };
    return { ok: true };
  }
  return { stop() { shutdown(); clearTimeout(restartT); }, health };
};

'use strict';
/* HomeLite – Kern: Helfer, Zustand, Navigation, Modal, Live-Updates */
const $ = (s, r = document) => r.querySelector(s);

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else if (k === 'selected') e.selected = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}

async function api(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let j = {};
  try { j = await r.json(); } catch { /* leer */ }
  if (r.status === 401 && !url.includes('login')) { showLogin(); throw new Error('Nicht angemeldet'); }
  if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status);
  return j;
}

function toast(msg, err) {
  const el = h('div', { class: err ? 'err' : '' }, msg);
  $('#toast').append(el);
  setTimeout(() => el.remove(), err ? 5000 : 2500);
}
const fail = (e) => toast(e.message || String(e), true);

// ---------- Modal ----------
function modal(title, body, buttons = [{ label: 'Schließen' }]) {
  const ov = $('#overlay');
  const close = () => { ov.classList.remove('show'); ov.replaceChildren(); };
  const foot = h('div', { class: 'foot' }, buttons.map((b) => h('button', {
    class: b.primary ? 'primary' : b.danger ? 'danger' : '',
    onclick: async (ev) => {
      ev.target.disabled = true;
      try { const r = b.onClick ? await b.onClick() : undefined; if (r !== false) close(); } catch (e) { fail(e); }
      ev.target.disabled = false;
    },
  }, b.label)));
  ov.replaceChildren(h('div', { class: 'modal' }, h('h3', {}, title), body, foot));
  ov.classList.add('show');
  ov.onclick = (e) => { if (e.target === ov) close(); };
  return { close };
}
const modalOpen = () => $('#overlay').classList.contains('show');

// ---------- Zustand ----------
let S = null;
const PAGES = {};
let page = localStorage.getItem('hl_page') || 'dash';
let logs = [];

const dev = (id) => S.devices.find((d) => d.id === id);
const st = (id) => S.states[id] || {};
// Zeitpunkt kurz: heute „14:05“, sonst „Mi. 18.11., 14:05“
const fmtWhen = (ts) => { if (!ts) return ''; const d = new Date(ts), n = new Date(); const t = d.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }); if (d.toDateString() === n.toDateString()) return t; const y = new Date(n); y.setDate(n.getDate() - 1); if (d.toDateString() === y.toDateString()) return 'gestern ' + t; return d.toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ', ' + t; };
// Text zu Weggehen/Ankunft einer Person
const awayText = (p) => {
  if (!p.known) return '';
  if (p.home) { const a = p.arrivedAt, l = p.leftAt; return [a ? `Angekommen ${fmtWhen(a)}` : '', l && a && l < a ? `zuletzt weg ${fmtWhen(l)} – ${fmtWhen(a)}` : ''].filter(Boolean).join(' · '); }
  return p.leftAt ? `Weg seit ${fmtWhen(p.leftAt)}` + (p.arrivedAt && p.arrivedAt < p.leftAt ? ` · zuletzt zuhause angekommen ${fmtWhen(p.arrivedAt)}` : '') : '';
};
const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
const fmtNum = (n, d = 1) => (n === undefined || n === null || isNaN(n) ? '–' : Number(n).toLocaleString('de-AT', { maximumFractionDigits: d }));
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

async function reload() {
  S = await api('GET', '/api/bootstrap');
  loadPluginAssets();
  renderAll();
}

function showUpdateNews() {
  const ui = S.updateInfo; if (!ui) return;
  modal(`HomeLite ${ui.latest} ist verfügbar`, h('div', {},
    h('p', { class: 'hint', style: 'margin-top:0' }, `Installiert: ${S.version}`),
    ui.notes.length ? h('ul', { style: 'padding-left:18px' }, ui.notes.map((n) => h('li', {}, h('b', {}, n.version + ' – '), n.text))) : h('p', {}, 'Neuerungen: siehe Software-Update.'),
    h('p', { class: 'hint' }, 'Installieren: Einstellungen → System & Wartung → Software-Update → „Nach Update suchen“. Vorher wird automatisch gesichert.')),
  [{ label: 'Später' }, { label: 'Zum Update', primary: true, onClick: () => { go('set'); } }]);
}

function renderStatus() {
  if (!S) return;
  const chips = [];
  const m = S.mqtt;
  chips.push(h('span', { class: 'chip ' + (m.ok ? 'ok' : m.configured ? 'bad' : '') }, m.ok ? 'MQTT ✓' : m.configured ? 'MQTT ✗' : 'MQTT –'));
  for (const p of S.presence) chips.push(h('span', { class: 'chip ' + (p.home ? 'ok' : '') }, `${p.home ? '🏠' : '🚶'} ${p.name}`));
  const modes = { auto: 'Heizung Auto', comfort: 'Heizung Komfort', eco: 'Heizung Absenkung', off: 'Heizung Aus' };
  if (S.heating.rooms.length) chips.push(h('span', { class: 'chip' }, '🌡 ' + (modes[S.heating.mode] || S.heating.mode)));
  const ui = S.updateInfo;
  if (ui && ui.newer) chips.unshift(h('span', { class: 'chip ok', style: 'cursor:pointer', title: 'Neue Version verfügbar', onclick: showUpdateNews }, '⬆ Update ' + ui.latest));
  $('#status').replaceChildren(...chips);
}

// Erweiterungen: Seite -> Modul
const PAGE_MOD = { energy: 'energy', heat: 'heating', geo: 'geo', where: 'where' };
const modOn = (id) => !!(S && S.modules && S.modules[id]);
const pluginRunning = (id) => !!(S && (S.plugins || []).some((p) => p.id === id && p.running));
const pluginInMenu = (id) => !!(S && (S.plugins || []).some((p) => p.id === id && p.menu !== false));
const navVisible = (k) => pageVisible(k) && (!k.startsWith('p_') || pluginInMenu(k.slice(2)));
const pageVisible = (k) => (k.startsWith('p_') ? pluginRunning(k.slice(2)) : !PAGE_MOD[k] || modOn(PAGE_MOD[k]));

// ---------- Plugins: Schnittstelle für client.js der Plugins ----------
const HL = {
  _on: new Map(),
  // Seite im Menü: HL.page('meine-id', { label, icon, render(el) })
  page(pluginId, def) {
    PAGES['p_' + pluginId] = { live: false, short: def.short || def.label, ...def };
    const set = PAGES.set;
    if (set) { delete PAGES.set; PAGES.set = set; }
    if (S) renderNav();
  },
  // Eigene Einstellungen eines Plugins (Einstellungen → Erweiterungen → Plugins → ⚙): HL.settings('id', { title, render(el) })
  _settings: new Map(),
  settings(pluginId, def) { this._settings.set(pluginId, def); if (typeof pluginsDraw === 'function') pluginsDraw(); },
  on(pluginId, cb) { (this._on.get(pluginId) || this._on.set(pluginId, []).get(pluginId)).push(cb); },
  api: (pluginId, method, sub, body) => api(method, `/api/plugins/${pluginId}/x/${sub}`, body),
  h, fill, toast, fail, rawApi: api, fmtTime, fmtNum, dev, st, modal, fld, sel, get S() { return S; },
};
window.HL = HL;
const pluginLoaded = new Map(); // id -> Version, für die ein Skript geladen wurde
function loadPluginAssets() {
  for (const p of (S && S.plugins) || []) {
    if (!p.running || pluginLoaded.has(p.id)) continue;
    pluginLoaded.set(p.id, p.version);
    if (p.style) document.head.append(h('link', { rel: 'stylesheet', href: `/api/plugins/${p.id}/client.css?v=${p.version}` }));
    if (p.client) document.body.append(h('script', { src: `/api/plugins/${p.id}/client.js?v=${p.version}`, defer: true }));
  }
}

function renderNav() {
  const keep = $('#nav').scrollLeft;
  $('#nav').replaceChildren(
    h('div', { class: 'brand-side' }, h('img', { class: 'logo', src: 'icon.svg', alt: '' }), 'HomeLite'),
    ...Object.entries(PAGES).filter(([k]) => navVisible(k) || k === page).map(([k, p]) => h('button', { class: k === page ? 'act' : '', onclick: () => go(k), title: p.label },
      h('span', { class: 'ni' }, p.icon || '•'), h('span', { class: 'nl' }, p.short || p.label))));
  // Untere Leiste (Handy): Scrollposition behalten und den aktiven Eintrag sichtbar halten
  const nav = $('#nav'); nav.scrollLeft = keep;
  const act = nav.querySelector('button.act');
  if (act && nav.scrollWidth > nav.clientWidth) { const l = act.offsetLeft; if (l < nav.scrollLeft + 8 || l + act.offsetWidth > nav.scrollLeft + nav.clientWidth - 8) nav.scrollLeft = l - (nav.clientWidth - act.offsetWidth) / 2; }
}

let renderedPage = null;
function renderPage() {
  if (!PAGES[page] || !pageVisible(page)) page = 'dash';
  const main = $('#main');
  // seitlich gescrollte Bereiche (Tabellen, Chip-Leisten) nach dem Neuzeichnen wieder an dieselbe Stelle setzen
  const keep = []; if (renderedPage === page) main.querySelectorAll('*').forEach((n, i) => { if (n.scrollLeft > 0) keep.push([i, n.scrollLeft]); });
  main.replaceChildren();
  PAGES[page].render(main); renderedPage = page;
  if (keep.length) { const all = main.querySelectorAll('*'); for (const [i, x] of keep) if (all[i] && all[i].scrollWidth > all[i].clientWidth) all[i].scrollLeft = x; }
}

function renderAll() { renderStatus(); renderNav(); renderPage(); }

function go(name) {
  page = name;
  localStorage.setItem('hl_page', name);
  renderNav();
  renderPage();
  window.scrollTo(0, 0);
}

let liveTimer = null;
// Nur während ein Bereich seitlich gewischt wird (Tabelle, Chip-Leiste) kurz nicht neu zeichnen.
// Tippen, Schalten und normales Scrollen der Seite verzögern die Anzeige NICHT.
let lastHScroll = 0;
document.addEventListener('scroll', (e) => { if (e.target !== document && e.target !== document.documentElement && e.target.scrollWidth > e.target.clientWidth) lastHScroll = Date.now(); }, { passive: true, capture: true });
function live() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    renderStatus();
    if (!PAGES[page] || !PAGES[page].live) return;
    const a = document.activeElement;
    if (modalOpen() || (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $('#main').contains(a))) return;
    if (Date.now() - lastHScroll < 1200) { live(); return; }
    renderPage();
  }, 250);
}

// ---------- Live-Verbindung ----------
let es = null, esOpened = false, esLast = 0, esDog = null;
function connect() {
  if (es) es.close();
  esOpened = false;
  es = new EventSource('/api/events');
  esLast = Date.now();
  // Nach (Wieder-)Verbindung den kompletten Zustand neu laden – in der Zwischenzeit verpasste Änderungen sonst nie sichtbar
  es.onopen = () => { esLast = Date.now(); if (esOpened) reload().catch(() => {}); esOpened = true; };
  es.onmessage = (m) => {
    esLast = Date.now();
    let d;
    try { d = JSON.parse(m.data); } catch { return; }
    if (!S) return;
    switch (d.t) {
      case 'state': S.states[d.id] = d.st; break;
      case 'presence': S.presence = d.presence; break;
      case 'heating': S.heating = { ...S.heating, ...d.heating }; break;
      case 'energy': S.energy = d.energy; break;
      case 'victron': S.victron = d.victron; break;
      case 'ecowitt': S.ecowitt = d.ecowitt; break;
      case 'matter': S.matter = d.matter; break;
      case 'broker': S.broker = d.broker; if (typeof brokerDraw === 'function' && brokerDraw()) return; break;
      case 'plugins': S.plugins = d.plugins; loadPluginAssets(); renderNav(); if (typeof pluginsDraw === 'function' && pluginsDraw()) return; break;
      case 'plugin': for (const cb of HL._on.get(d.id) || []) { try { cb(d.data); } catch (e) { console.error(e); } } return;
      case 'devices': clearTimeout(HL._rl); HL._rl = setTimeout(() => reload().catch(() => {}), 400); return;
      case 'coiot': S.coiot = d.coiot; if (typeof coiotDraw === 'function') coiotDraw(); return;
      case 'shellyfw': S.shellyfw = d.shellyfw; if (typeof shellyFwDraw === 'function') shellyFwDraw(); return;
      case 'appletv': S.appletv = d.appletv; break;
      case 'findmy': S.findmy = d.findmy; break;
      case 'mqtt': S.mqtt = { ...S.mqtt, ...d.mqtt }; S.discovery = d.discovery; break;
      case 'history': if (typeof histPush === 'function') histPush(d); return;
      case 'log': logs.push(d.e); if (logs.length > 200) logs.shift(); if (page === 'set') { const el = $('#loglist'); if (el) el.prepend(logLine(d.e)); } return;
      default: return;
    }
    live();
  };
  es.onerror = () => { if (es.readyState === 2) setTimeout(boot, 3000); };
  // Wächter: kommt länger als 70 s nichts (auch kein Ping), ist die Verbindung tot → neu aufbauen
  clearInterval(esDog);
  esDog = setInterval(() => { if (S && Date.now() - esLast > 70000) { esLast = Date.now(); connect(); reload().catch(() => {}); } }, 15000);
}
// Kommt die Seite aus dem Hintergrund zurück (Handy/Tablet), sofort frisch laden
document.addEventListener('visibilitychange', () => { if (!document.hidden && S && es && Date.now() - esLast > 25000) { connect(); reload().catch(() => {}); } });

const logLine = (e) => h('div', { class: e.level }, `${new Date(e.ts).toLocaleTimeString('de-AT')}  ${e.msg}`);

// ---------- Login ----------
function showLogin() {
  if (es) { es.close(); es = null; }
  S = null;
  document.body.classList.add('loggedout');
  $('#nav').replaceChildren();
  $('#status').replaceChildren();
  const pw = h('input', { type: 'password', placeholder: 'Passwort', autocomplete: 'current-password', autofocus: true });
  const go = async () => {
    try { await api('POST', '/api/login', { password: pw.value }); await boot(); } catch (e) { fail(e); }
  };
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('#main').replaceChildren(h('div', { class: 'card login' }, h('img', { class: 'logo big-logo', src: 'icon.svg', alt: '' }), h('h3', {}, 'HomeLite'), h('p', { class: 'hint', style: 'margin:0 0 12px' }, 'Bitte anmelden'), pw, h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'primary', style: 'width:100%', onclick: go }, 'Anmelden'))));
  pw.focus();
}

async function boot() {
  try {
    S = await api('GET', '/api/bootstrap');
  } catch { return; }
  document.body.classList.remove('loggedout');
  loadPluginAssets();
  try { logs = await api('GET', '/api/log'); } catch { /* ignorieren */ }
  if (!PAGES[page]) page = 'dash';
  renderAll();
  connect();
}

// Hilfsfunktionen für Formulare
function fld(label, input) { return h('label', { class: 'f' }, label, input); }
function chk(label, checked, onchange) { return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }), label); }
// wie replaceChildren, aber mit verschachtelten Listen und ohne null/false
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
}
function toggle(checked, onchange) {
  return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }));
}
function sel(options, value, onchange, extra) {
  const entries = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options);
  return h('select', { ...extra, onchange: (e) => onchange(e.target.value) }, entries.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
}
function copyBtn(text) {
  return h('button', { class: 'sm', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Kopiert'); } catch { toast('Kopieren nicht möglich – bitte manuell markieren', true); } } }, 'Kopieren');
}

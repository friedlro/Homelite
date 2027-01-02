'use strict';
// Grenzen für den KI-Zugriff (MCP) an einer Stelle.
// Alles, was ein KI-Werkzeug auslöst (auch über Automationen, Flows oder Plugins), läuft in diesem Kontext.
// devices.control(), devices.publish() und die Auto-Befehle prüfen ihn.
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();
const RISKY_CAR = ['unlock', 'open_trunk', 'unlock_charger'];
const LOCK_OK = ['lock', 'on']; // bei Schlössern bedeutet „on“ = zusperren; „off“ und „toggle“ können aufsperren
const NO_UNLOCK = 'Aufsperren ist für den KI-Zugriff nicht erlaubt (in den Einstellungen freigeben).';
const NO_DISARM = 'Unscharf schalten ist über den KI-Zugriff nicht möglich.';

const policy = () => als.getStore();
const run = (p, fn) => als.run(p, fn);
// Eigene Regeln des Nutzers (durch Auslöser gestartet) laufen ohne KI-Grenzen
const detach = (fn) => als.exit(fn);

const isAlarmSwitch = (dev) => dev.plugin === 'alarmzentrale' && dev.type === 'switch';

function checkDevice(dev, action, p = policy()) {
  if (!p || !dev) return;
  if (dev.type === 'lock' && !p.allowUnlock && !LOCK_OK.includes(String(action))) throw new Error(NO_UNLOCK);
  if (isAlarmSwitch(dev) && action !== 'on') throw new Error(NO_DISARM);
}
function checkCar(command, p = policy()) {
  if (p && !p.allowUnlock && RISKY_CAR.includes(String(command))) throw new Error(NO_UNLOCK);
}
function checkMqtt(topic, payload, devices, p = policy()) {
  if (!p || p.allowUnlock) return;
  const parts = String(topic).split('/');
  const lock = devices.some((d) => d.type === 'lock' && ((d.cmd && d.cmd.topic === topic) || parts.includes(d.name)));
  let decoded = String(payload);
  try { decoded += JSON.stringify(JSON.parse(decoded)); } catch { /* kein JSON */ } // „\u0055NLOCK“ zählt auch
  if (lock || /unlock/i.test(decoded)) throw new Error(NO_UNLOCK);
}
// Aktionen einer Automation (auch in „if“-Zweigen), die die KI anlegen, ändern oder ausführen will
function checkActions(list, devices, p) {
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== 'object') continue;
    if (a.type === 'if') { checkActions(a.then, devices, p); checkActions(a.else, devices, p); }
    else if (a.type === 'device') checkDevice(devices.find((d) => d.id === a.device), a.action, p);
    else if (a.type === 'car') checkCar(a.command, p);
    else if (a.type === 'mqtt') {
      // Platzhalter würden erst beim Ausführen eingesetzt und wären hier nicht prüfbar
      if (p && !p.allowUnlock && /\{\{/.test(`${a.topic}${a.payload}`)) throw new Error('Platzhalter in MQTT-Aktionen sind für den KI-Zugriff nicht erlaubt.');
      checkMqtt(a.topic, a.payload, devices, p);
    }
  }
}

// Über die KI darf die Alarmanlage nicht von „Abwesend“ auf „Zuhause“ abgeschwächt werden
function checkAlarmMode(dev, devices, states, p = policy()) {
  if (!p || !isAlarmSwitch(dev) || dev.key !== 'alarm:zuhause') return;
  if (devices.some((d) => isAlarmSwitch(d) && d.key === 'alarm:abwesend' && (states.get(d.id) || {}).on)) throw new Error(NO_DISARM);
}

module.exports = { run, detach, checkAlarmMode, policy, checkDevice, checkCar, checkMqtt, checkActions, RISKY_CAR };

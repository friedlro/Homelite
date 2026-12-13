// Seite „Zigbee direkt“: Dongle-Status, Anlernen, Geräte, Kanal, Backup/Restore, Installation
(() => {
  const { h, fill, toast, fail, modal } = HL;
  let M = null, tick = null, BK = null, scan = null, open = new Set(), fl = '';
  const call = (m, sub, body) => HL.api('zigbee', m, sub, body);
  const box = () => document.getElementById('zg-box');
  const when = (s) => (s ? new Date(s).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
  const ago = (ts) => { if (!ts) return '–'; const s = Math.max(0, Date.now() / 1000 - ts); return s < 90 ? 'gerade eben' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' Tage'; };
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB');
  const saveFile = (name, mime, text) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const STATES = { online: ['ok', 'verbunden'], starting: ['', 'verbindet …'], stopped: ['', 'angehalten'], error: ['bad', 'Fehler'], noenv: ['bad', 'nicht installiert'], config: ['bad', 'nicht konfiguriert'] };
  const POWER = (p) => String(p || '').replace(/^PowerSource\./, '').replace('Mains', 'Netz').replace('Battery', 'Batterie');
  const lqiPill = (v) => (v === null || v === undefined ? h('span', { class: 'hint' }, '–') : h('span', { class: 'pill ' + (v >= 100 ? 'ok' : v >= 50 ? '' : 'bad') }, 'LQI ' + v));

  // ---- Dongle ----
  function dongleCard() {
    const [cls, txt] = STATES[M.status] || ['', M.status];
    const I = M.info || {}, C = M.conn || {};
    const ziel = C.connection === 'usb' ? (C.device || 'USB-Pfad fehlt') : `${C.host || 'Adresse fehlt'}:${C.port}`;
    const online = M.status === 'online';
    const chSel = h('select', { style: 'max-width:90px' }, Array.from({ length: 16 }, (_, i) => 11 + i).map((c) => h('option', { value: c, selected: c === I.channel }, String(c))));
    return h('div', { class: 'card', style: 'padding:12px;margin:10px 0' },
      h('div', { class: 'row sb' }, h('b', {}, '📡 Funk-Dongle'), h('span', { class: 'pill ' + cls }, txt)),
      h('div', { class: 'hint', style: 'margin-top:6px' }, `${C.radio.toUpperCase()} · ${ziel}${C.connection === 'usb' ? '' : ' (Netzwerk)'} · ${C.baudrate} Baud`),
      online ? h('div', { class: 'hint', style: 'margin-top:4px' }, [`Kanal ${I.channel}`, I.pan_id ? `PAN ${I.pan_id}` : '', I.manufacturer || I.model ? [I.manufacturer, I.model].filter(Boolean).join(' ') : '', I.version ? 'Firmware ' + I.version : '', I.coordinator_ieee ? 'IEEE ' + I.coordinator_ieee : '', `${I.devices ?? M.devices.length} Geräte`].filter(Boolean).join(' · ')) : null,
      M.code === 'mismatch' && M.detail ? h('div', { style: 'margin-top:8px;padding:8px;border:1px solid var(--bad);border-radius:8px' },
        h('b', {}, 'Das Zigbee-Netz auf dem Dongle ist ein anderes als in der Datenbank des Plugins'),
        h('div', { class: 'hint', style: 'margin-top:4px' }, `Dongle jetzt: Kanal ${M.detail.dongle.channel}, PAN ${M.detail.dongle.pan_id}, Adresse ${M.detail.dongle.ieee}`),
        h('div', { class: 'hint' }, `Gespeichert (${when(M.detail.database.time)}): Kanal ${M.detail.database.channel}, PAN ${M.detail.database.pan_id}, Adresse ${M.detail.database.ieee}`),
        h('div', { class: 'hint', style: 'margin-top:4px' }, 'Das passiert z. B. nach einem anderen Dongle, einem Zurücksetzen oder wenn zwischendurch ein anderes Programm (Zigbee2MQTT …) ein Netz angelegt hat. Das Plugin überschreibt nichts, solange du nicht entscheidest:'),
        h('div', { class: 'row', style: 'gap:8px;margin-top:8px;flex-wrap:wrap' },
          h('button', { class: 'sm primary', onclick: () => { if (confirm('Netz des Dongles übernehmen?\n\nDie bisherige Datenbank wird beiseitegelegt (zigbee.db.bak-…, nicht gelöscht). Geräte aus dem alten Netz sind danach nicht mehr in der Liste und müssen neu angelernt werden, falls sie nicht zum Netz des Dongles gehören.')) call('POST', 'mismatch', { mode: 'adopt' }).catch(fail); } }, 'Netz des Dongles übernehmen'),
          h('button', { class: 'sm danger', onclick: () => { if (confirm('Gespeichertes Netz auf den Dongle zurückschreiben?\n\nDas Netz auf dem Dongle (Kanal ' + M.detail.dongle.channel + ', PAN ' + M.detail.dongle.pan_id + ') wird überschrieben. Geräte, die dort angelernt sind, verlieren die Verbindung.')) call('POST', 'mismatch', { mode: 'restore' }).catch(fail); } }, 'Gespeichertes Netz auf Dongle schreiben'))) : null,
      !online && M.msg && M.code !== 'mismatch' ? h('div', { class: 'hint', style: 'margin-top:4px;color:' + (M.status === 'error' ? 'var(--bad)' : 'inherit') }, M.msg) : null,
      M.status === 'error' && M.code !== 'mismatch' ? h('div', { class: 'hint', style: 'margin-top:4px' }, 'Es wird alle 30 Sekunden neu versucht. Der Dongle kann nur von EINEM Programm gehalten werden: Zigbee2MQTT, Home Assistant/ZHA und das Zigbee2MQTT-Plugin müssen beendet sein. Dongle Max: Modus „Zigbee Coordinator“ (TCP), Port 6638.') : null,
      h('div', { class: 'row', style: 'gap:8px;margin-top:8px;flex-wrap:wrap' },
        !online ? h('button', { class: 'sm primary', onclick: () => call('POST', 'start', {}).then(() => toast('Verbinde …')).catch(fail) }, '▶ Verbinden') : h('button', { class: 'sm', onclick: () => call('POST', 'stop', {}).then(() => toast('Angehalten')).catch(fail) }, '⏹ Trennen'),
        h('button', { class: 'sm danger', onclick: () => { if (confirm('Datenbank des Plugins zurücksetzen?\n\nSinnvoll, wenn der Dongle auf Werkseinstellungen zurückgesetzt wurde oder ausgetauscht ist. Die alte Datenbank wird beiseitegelegt (zigbee.db.bak-…). Die Geräteliste ist danach leer; Geräte melden sich wieder, wenn sie im selben Netz bleiben, sonst neu anlernen. Danach kann ein Backup eingespielt werden.')) call('POST', 'dbreset', {}).then(() => toast('Datenbank zurückgesetzt, verbinde …')).catch(fail); } }, '♻ Datenbank zurücksetzen'),
        C.connection !== 'usb' ? h('button', { class: 'sm', onclick: () => call('POST', 'test', {}).then((r) => toast(r.msg, !r.ok)).catch(fail) }, '✔ Port testen') : null,
        online ? [h('span', { class: 'hint' }, 'Kanal wechseln:'), chSel,
          h('button', { class: 'sm', onclick: (e) => { const c = Number(chSel.value); if (c === I.channel) return toast('Schon auf Kanal ' + c); if (!confirm(`Funkkanal von ${I.channel} auf ${c} wechseln?\n\nGeräte folgen automatisch; batteriebetriebene Geräte brauchen manchmal Minuten bis Stunden, im Zweifel neu anlernen. Vorher wird ein Backup erstellt.`)) return; e.target.disabled = true; call('POST', 'channel', { channel: c }).then(() => toast('Kanal gewechselt')).catch(fail).finally(() => { e.target.disabled = false; }); } }, 'Wechseln'),
          h('button', { class: 'sm', onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Scanne …'; call('POST', 'scan', {}).then((r) => { scan = r.scan; draw(); }).catch((x) => { fail(x); draw(); }); } }, '📶 Kanäle prüfen')] : null),
      scan ? h('div', { style: 'margin-top:8px' }, h('div', { class: 'hint' }, 'Funk-Auslastung je Kanal (weniger ist besser, 0–255):'),
        h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;margin-top:4px' }, Object.entries(scan).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, v]) => h('span', { class: 'pill ' + (v < 60 ? 'ok' : v < 140 ? '' : 'bad') }, `${c}: ${v}`)))) : null);
  }

  // ---- Installation ----
  function envCard() {
    const E = M.env || {};
    if (E.ready && !E.busy && E.ok !== false) return null;
    return h('div', { class: 'card', style: 'padding:12px;margin:10px 0' },
      h('div', { class: 'row sb' }, h('b', {}, '🧩 Zigbee-Software'), h('span', { class: 'pill ' + (E.ready ? 'ok' : 'bad') }, E.busy ? 'läuft …' : E.ready ? 'installiert' : 'fehlt')),
      h('div', { class: 'hint', style: 'margin-top:4px' }, 'Das Plugin braucht Python 3.12+ mit zigpy, bellows, zha und zha-quirks (Download von pypi.org, ca. 100 MB, einige Minuten). Es wird in einer eigenen Umgebung im Plugin-Ordner installiert und verändert das System nicht.'),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'sm primary', disabled: !!E.busy, onclick: () => call('POST', 'install', {}).then(() => toast('Installation gestartet')).catch(fail) }, E.busy ? 'Installiere …' : '⬇ Installieren')),
      E.log && E.log.length ? h('pre', { style: 'margin:8px 0 0;max-height:180px;overflow:auto;font-size:11px;white-space:pre-wrap' }, E.log.slice(-25).join('\n')) : null);
  }

  // ---- Anlernen ----
  function joinCard() {
    const joining = M.join && M.join > Date.now();
    return h('div', { class: 'card', style: 'padding:12px;margin:10px 0' },
      h('div', { class: 'row sb' }, h('b', {}, '➕ Gerät anlernen'), joining ? h('span', { class: 'pill ok' }, 'offen ', h('span', { id: 'zg-cd' }, Math.max(0, Math.ceil((M.join - Date.now()) / 1000)) + ' s')) : null),
      h('div', { class: 'hint', style: 'margin-top:4px' }, 'Anlernen öffnen, dann am Gerät den Pairing-Modus starten (bei den meisten Geräten Reset-Taste ca. 5 s drücken oder Gerät 5× ein-/ausschalten). Das Gerät erscheint danach automatisch.'),
      h('div', { class: 'row', style: 'gap:8px;margin-top:8px' },
        h('button', { class: 'sm primary', disabled: M.status !== 'online', onclick: () => call('POST', 'permit', { time: 120 }).then(() => toast('Anlernen für 2 Minuten offen')).catch(fail) }, '120 s öffnen'),
        joining ? h('button', { class: 'sm', onclick: () => call('POST', 'permit', { time: 0 }).catch(fail) }, 'Schließen') : null));
  }

  // ---- Geräte ----
  // Altes HomeLite-Gerät (z. B. Couchlicht von Zigbee2MQTT) diesem Zigbee-Gerät zuordnen
  function adoptDialog(d, e) {
    const S = (HL.S && HL.S.devices) || [];
    const cands = S.filter((x) => x.type === e.htype && x.plugin !== 'zigbee' && (x.plugin === 'zigbee2mqtt' || x.driver !== 'plugin' || x.pending));
    const opts = { '': e.linked ? '— Zuordnung aufheben (eigenes Gerät) —' : '— bitte wählen —' };
    for (const x of cands.sort((a, b) => a.name.localeCompare(b.name, 'de'))) opts[x.id] = `${x.name}${x.room ? ' (' + x.room + ')' : ''} · ${x.plugin === 'zigbee2mqtt' ? 'Zigbee2MQTT' : x.driver || 'Gerät'}`;
    let sel = '';
    const body = h('div', {}, h('p', { class: 'hint', style: 'margin-top:0' }, `„${d.name}“ (${e.platform}) wird ein vorhandenes HomeLite-Gerät. Das alte Gerät behält ID, Name, Raum und alle Automationen, steuert ab jetzt aber diesen Zigbee-Eintrag. Ein schon automatisch angelegtes neues Gerät dafür wird entfernt.`), HL.fld('Altes HomeLite-Gerät', HL.sel(opts, '', (v) => { sel = v; })), cands.length ? null : h('p', { class: 'hint' }, `Keine passenden Geräte vom Typ „${e.htype}“ gefunden.`));
    modal('Altes Gerät zuordnen', body, [{ label: 'Abbrechen' }, { label: 'Zuordnen', primary: true, onClick: async () => { if (!sel && !e.linked) { toast('Bitte ein Gerät wählen', true); return false; } await call('POST', 'adopt', { ieee: d.ieee, uid: e.uid, deviceId: sel }); toast('Zugeordnet'); } }]);
  }

  function entityRow(d, e) {
    const s = e.state || {};
    const v = s.native_value !== undefined ? s.native_value : s.is_on !== undefined ? (s.is_on ? 'an' : 'aus') : s.on !== undefined ? (s.on ? 'an' : 'aus') : s.current_position !== undefined ? s.current_position + ' %' : s.is_locked !== undefined ? (s.is_locked ? 'verriegelt' : 'offen') : s.current_temperature !== undefined ? s.current_temperature + ' °C' : s.state !== undefined ? s.state : s.current_option !== undefined ? s.current_option : '';
    const label = h('span', {}, `${e.platform} · ${e.name || e.device_class || e.uid.slice(-12)}`, e.category ? ` (${e.category})` : '');
    let ctl = null;
    if (e.platform === 'number') { const i = h('input', { type: 'number', value: s.state ?? s.native_value ?? v, min: e.min ?? '', max: e.max ?? '', step: e.step ?? 'any', style: 'width:90px' }); ctl = [i, h('button', { class: 'sm', onclick: () => call('POST', 'entity', { ieee: d.ieee, uid: e.uid, value: i.value }).then(() => toast('Gesetzt')).catch(fail) }, 'OK')]; }
    else if (e.platform === 'select') { const opts = e.options || s.options || []; const sl = h('select', {}, opts.map((o) => h('option', { value: o, selected: o === (s.current_option ?? s.state) }, o))); ctl = [sl, h('button', { class: 'sm', onclick: () => call('POST', 'entity', { ieee: d.ieee, uid: e.uid, value: sl.value }).then(() => toast('Gesetzt')).catch(fail) }, 'OK')]; }
    else if (e.platform === 'button') ctl = h('button', { class: 'sm', onclick: () => call('POST', 'entity', { ieee: d.ieee, uid: e.uid }).then(() => toast('Ausgeführt')).catch(fail) }, 'Auslösen');
    else if (e.platform === 'switch' && (e.category === 'config' || e.category === 'diagnostic')) ctl = h('button', { class: 'sm', onclick: () => call('POST', 'entity', { ieee: d.ieee, uid: e.uid, value: !s.is_on }).then(() => toast('Gesetzt')).catch(fail) }, s.is_on ? 'ausschalten' : 'einschalten');
    const adoptBtn = e.mapped && e.htype ? h('button', { class: 'sm', onclick: () => adoptDialog(d, e) }, e.linked ? '⇄ zugeordnet' : '⇄ Altes Gerät zuordnen') : null;
    return h('div', { class: 'row sb', style: 'gap:6px;padding:3px 0;flex-wrap:wrap' }, h('div', { class: 'hint' }, label, ' ', h('span', { style: e.mapped ? 'color:var(--ok,#2a2)' : '' }, e.mapped ? '→ HomeLite-Gerät' : ''), ' ', adoptBtn), h('div', { class: 'row', style: 'gap:6px' }, h('b', {}, v === null || v === undefined ? '' : String(v) + (e.unit ? ' ' + e.unit : '')), ctl));
  }
  function devCard(d) {
    const isOpen = open.has(d.ieee);
    const nameIn = h('input', { value: d.name }), roomIn = h('input', { value: d.room || '', placeholder: 'Raum' });
    return h('div', { class: 'card', style: 'padding:10px;margin:8px 0' },
      h('div', { class: 'row sb', style: 'gap:8px;flex-wrap:wrap;cursor:pointer', onclick: () => { if (isOpen) open.delete(d.ieee); else open.add(d.ieee); draw(); } },
        h('div', {}, h('b', {}, (d.available ? '' : '⚠ ') + d.name), ' ', h('span', { class: 'hint' }, `${d.manufacturer || '?'} ${d.model || '?'}`)),
        h('div', { class: 'row', style: 'gap:6px' }, d.battery !== null ? h('span', { class: 'pill ' + (d.battery < 20 ? 'bad' : '') }, '🔋 ' + Math.round(d.battery) + ' %') : null, lqiPill(d.lqi), h('span', { class: 'pill ' + (d.available ? 'ok' : 'bad') }, d.available ? 'erreichbar' : 'nicht erreichbar'))),
      isOpen ? h('div', { style: 'margin-top:8px' },
        h('div', { class: 'hint' }, [`IEEE ${d.ieee}`, `Adresse ${d.nwk}`, POWER(d.power), String(d.type || '').replace('DeviceType.', ''), d.sw ? 'FW ' + d.sw : '', `zuletzt gesehen ${ago(d.last_seen)}`].filter(Boolean).join(' · ')),
        h('div', { class: 'hint', style: 'margin-top:2px' }, d.quirk ? `Treiber (Quirk): ${d.quirk}` : 'Standard-Zigbee-Profil (kein Sonderfall nötig)'),
        h('div', { style: 'margin-top:8px' }, d.entities.length ? d.entities.map((e) => entityRow(d, e)) : h('div', { class: 'hint' }, 'Keine Entitäten erkannt – „Neu abfragen“ versuchen. Bei unbekannten Geräten hilft ein Hinweis mit Hersteller/Modell (siehe LIESMICH, „Gerät wird nicht unterstützt“).')),
        d.endpoints.length ? h('details', { style: 'margin-top:6px' }, h('summary', { class: 'hint' }, 'Technisch: Endpunkte und Cluster'), d.endpoints.map((p) => h('div', { class: 'hint', style: 'font-family:monospace;font-size:11px' }, `EP${p.ep} Profil 0x${(p.profile || 0).toString(16)} Typ ${p.device_type}  in: ${p.in.join(' ')}  out: ${p.out.join(' ')}`))) : null,
        h('div', { class: 'row', style: 'gap:6px;margin-top:8px;flex-wrap:wrap' }, nameIn, roomIn,
          h('button', { class: 'sm', onclick: () => call('POST', 'rename', { ieee: d.ieee, name: nameIn.value, room: roomIn.value }).then((r) => toast(r.note || 'Gespeichert')).catch(fail) }, 'Name/Raum'),
          h('button', { class: 'sm', onclick: () => call('POST', 'poll', { ieee: d.ieee }).then((r) => toast(r.failed ? `Abgefragt, ${r.failed} ohne Antwort (Batteriegerät schläft?)` : 'Abgefragt')).catch(fail) }, '↻ Werte abfragen'),
          h('button', { class: 'sm', onclick: (e) => { e.target.disabled = true; toast('Neu abfragen …'); call('POST', 'reinterview', { ieee: d.ieee }).then(() => toast('Fertig')).catch(fail).finally(() => { e.target.disabled = false; }); } }, '🔍 Neu abfragen'),
          h('button', { class: 'sm danger', onclick: () => { if (confirm(`„${d.name}“ aus dem Zigbee-Netz entfernen?\n(Batteriegeräte antworten nur, wenn sie wach sind – ggf. Taste am Gerät drücken. HomeLite-Geräte werden mit entfernt.)`)) call('POST', 'remove', { ieee: d.ieee }).then(() => toast('Entfernt')).catch(fail); } }, '🗑 Entfernen'))) : null);
  }

  // ---- Backup ----
  function restoreDialog(b) {
    modal('Backup einspielen (Restore)', h('div', {}, h('p', { class: 'hint', style: 'margin-top:0' }, 'Das Backup schreibt Netzwerkschlüssel, Kanal, PAN-ID und Koordinator-Adresse auf den angeschlossenen Dongle. So übernimmt ein neuer oder zurückgesetzter Dongle das bisherige Zigbee-Netz, und die angelernten Geräte verbinden sich wieder (ohne neu anlernen).'),
      h('p', { class: 'hint' }, 'Ablauf: Der aktuelle Zustand wird zuerst gesichert („vor Restore“), dann wird das Backup geschrieben und die Zigbee-Verbindung neu gestartet. Die Geräteliste selbst liegt in der Plugin-Datenbank und bleibt erhalten; bei einem frischen Plugin-Ordner müssen Geräte neu angelernt werden, wenn sie nicht von selbst wieder auftauchen.'),
      h('p', { class: 'hint', style: 'color:var(--bad)' }, 'Nur einspielen, wenn das Netz wirklich wiederhergestellt werden soll – ein laufendes Netz wird überschrieben.')),
    [{ label: 'Abbrechen' }, { label: 'Jetzt einspielen', primary: true, onClick: async () => { await call('POST', `restore/${b.name}`, {}); toast('Eingespielt, Verbindung wird neu aufgebaut'); } }]);
  }
  function backupCard() {
    if (!BK) return null;
    const pick = h('input', { type: 'file', accept: '.json', style: 'display:none', onchange: () => { const f = pick.files[0]; if (!f) return; if (f.size > 200 * 1024) return toast('Datei zu groß', true); const rd = new FileReader(); rd.onload = () => call('POST', 'backup-upload', { content: String(rd.result) }).then((r) => { BK.backups = r.backups; toast('Backup hochgeladen'); draw(); }).catch(fail); rd.readAsText(f); pick.value = ''; } });
    const zpick = h('input', { type: 'file', accept: '.zip', style: 'display:none', onchange: () => { const f = zpick.files[0]; if (!f) return; if (f.size > 600 * 1024) return toast('ZIP zu groß (maximal ca. 600 kB) – nur coordinator_backup.json, configuration.yaml und database.db zippen', true); const rd = new FileReader(); rd.onload = () => { const b64 = String(rd.result).split(',')[1]; call('POST', 'import-z2m', { b64 }).then((r) => { BK.backups = r.backups; draw(); toast(`Eingelesen: Kanal ${r.channel}, ${r.names} Gerätenamen`); const b = r.backups.find((x) => x.name === r.name); if (b && M.status === 'online') restoreDialog(b); }).catch(fail); }; rd.readAsDataURL(f); zpick.value = ''; } });
    return h('div', { class: 'card', style: 'padding:12px;margin:10px 0' },
      h('div', { class: 'row sb' }, h('b', {}, '💾 Backup & Restore'), h('span', { class: 'pill' }, BK.auto ? 'automatisch täglich' : 'nur manuell')),
      h('div', { class: 'hint', style: 'margin-top:4px' }, 'Ein Backup enthält die Netzwerkdaten des Koordinators (Schlüssel, Kanal, PAN-ID) im Standardformat „Open Coordinator Backup“ (auch von Zigbee2MQTT/ZHA lesbar). Es ist geheim zu halten – wer die Datei hat, kann dem Netz beitreten.'),
      h('div', { class: 'row', style: 'gap:8px;margin-top:8px;flex-wrap:wrap' },
        h('button', { class: 'sm primary', disabled: M.status !== 'online', onclick: (e) => { e.target.disabled = true; call('POST', 'backup', {}).then((r) => { BK.backups = r.backups; toast('Backup erstellt'); draw(); }).catch((x) => { fail(x); draw(); }); } }, '💾 Backup jetzt erstellen'),
        h('button', { class: 'sm', onclick: () => pick.click() }, '⬆ Backup-Datei hochladen'), pick,
        h('button', { class: 'sm', onclick: () => zpick.click() }, '⬆ Zigbee2MQTT-Backup (.zip) einlesen'), zpick),
      BK.backups.length ? h('div', { style: 'margin-top:8px' }, BK.backups.map((b) => h('div', { class: 'row sb', style: 'padding:6px 0;border-top:1px solid var(--line,#ddd);gap:6px;flex-wrap:wrap' },
        h('div', {}, h('b', {}, when(b.t)), ' ', h('span', { class: 'hint' }, `${kb(b.size)}${b.note ? ' · ' + b.note : ''}`)),
        h('div', { class: 'row', style: 'gap:6px' }, h('button', { class: 'sm', onclick: () => call('GET', `backup/${b.name}`).then((r) => saveFile(r.filename, 'application/json', r.content)).catch(fail) }, '⬇'),
          h('button', { class: 'sm primary', disabled: M.status !== 'online', onclick: () => restoreDialog(b) }, 'Restore'),
          h('button', { class: 'sm danger', onclick: () => { if (confirm('Dieses Backup löschen?')) call('DELETE', `backup/${b.name}`).then((r) => { BK.backups = r.backups; draw(); }).catch(fail); } }, '🗑'))))) : h('div', { class: 'hint', style: 'margin-top:8px' }, 'Noch kein Backup vorhanden.'));
  }

  // ---- Einstellungen (direkt auf der Seite, gleiche Felder wie das Zahnrad) ----
  let CF = null, CV = {}, cfOpen = false;
  function loadCfg() {
    return HL.rawApi('GET', '/api/plugins').then((l) => { const p = (l || []).find((x) => x.id === 'zigbee'); if (p) { CF = p.config || []; CV = {}; CF.forEach((f) => { CV[f.key] = f.type === 'password' ? '' : f.value; }); } }).catch(() => {});
  }
  function settingsCard() {
    const body = [];
    if (cfOpen) {
      if (!CF) body.push(h('div', { class: 'hint' }, 'Lade Einstellungen …'));
      else {
        CF.forEach((f) => {
          let inp;
          if (f.type === 'bool') inp = h('input', { type: 'checkbox', checked: !!CV[f.key], onchange: (e) => { CV[f.key] = e.target.checked; } });
          else if (f.type === 'select') inp = HL.sel(f.options || {}, CV[f.key] === undefined || CV[f.key] === null ? '' : CV[f.key], (v) => { CV[f.key] = v; });
          else if (f.type === 'textarea') inp = h('textarea', { rows: 3, oninput: (e) => { CV[f.key] = e.target.value; } }, CV[f.key] || '');
          else inp = h('input', { type: f.type === 'password' ? 'password' : f.type === 'number' ? 'number' : 'text', value: CV[f.key] === undefined || CV[f.key] === null ? '' : CV[f.key], placeholder: f.type === 'password' && f.hasValue ? '(gesetzt – leer lassen = behalten)' : f.placeholder || '', oninput: (e) => { CV[f.key] = f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value; } });
          body.push(HL.fld(f.label, inp), f.help ? h('div', { class: 'hint', style: 'margin:-4px 0 8px' }, f.help) : null);
        });
        body.push(h('div', { class: 'row', style: 'gap:8px;margin-top:6px' }, h('button', { onclick: (e) => { e.target.disabled = true; const vals = {}; CF.forEach((f) => { if (f.type === 'password' && !CV[f.key]) return; vals[f.key] = CV[f.key]; }); HL.rawApi('PUT', '/api/plugins/zigbee', { config: vals }).then(() => { toast('Gespeichert – Verbindung wird neu aufgebaut'); cfOpen = false; return loadCfg(); }).catch(fail).finally(() => draw()); } }, 'Speichern'), h('button', { class: 'sm', onclick: () => { cfOpen = false; draw(); } }, 'Abbrechen')));
      }
    }
    return h('div', { class: 'card', style: 'margin:8px 0' }, h('div', { class: 'row sb' }, h('b', {}, '⚙ Einstellungen'), h('button', { class: 'sm', onclick: () => { cfOpen = !cfOpen; if (cfOpen && !CF) loadCfg().then(draw); draw(); } }, cfOpen ? 'Schließen' : 'Bearbeiten')), body);
  }

  // ---- Mesh-Karte ----
  let MESH = null, meshOpen = false, meshBusy = false, meshAll = false, meshSel = '';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, a = {}, ...kids) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(a)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (const c of kids.flat()) { if (c === null || c === undefined || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return e;
  };
  const lqiColor = (v, ok) => (ok === false || v === null || v === undefined ? '#8a8f98' : v >= 100 ? '#2e9d5a' : v >= 50 ? '#e0a020' : '#d04040');

  // Baum + Position aller Geräte berechnen (reine Funktion, ohne DOM)
  function meshLayout(devices, mesh) {
    const R = 190;
    const nodes = new Map();
    nodes.set(mesh.coord, { id: mesh.coord, name: 'Dongle', kind: 'coord', lqi: null, ok: true });
    for (const d of devices) nodes.set(d.ieee, { id: d.ieee, name: d.name, kind: /end/i.test(String(d.type)) ? 'end' : 'router', lqi: d.lqi, ok: d.available !== false, dev: d });
    const best = new Map(); // "a|b" -> beste LQI in irgendeiner Richtung
    const kids = new Map(); // Eltern -> Kinder laut Nachbartabelle des Elternteils
    for (const l of mesh.links) {
      if (!nodes.has(l.from) || !nodes.has(l.to) || l.from === l.to) continue;
      const k = [l.from, l.to].sort().join('|');
      best.set(k, Math.max(best.get(k) || 0, l.lqi));
      if (l.rel === 1) { const a = kids.get(l.to) || []; a.push({ p: l.from, lqi: l.lqi }); kids.set(l.to, a); }
      if (l.rel === 0) { const a = kids.get(l.from) || []; a.push({ p: l.to, lqi: l.lqi }); kids.set(l.from, a); }
    }
    const lq = (a, b) => best.get([a, b].sort().join('|')) || 0;
    // Router-Baum: Breitensuche ab dem Dongle über Router-Verbindungen, bei gleicher Tiefe gewinnt die beste LQI
    const parent = new Map(), depth = new Map([[mesh.coord, 0]]);
    let frontier = [mesh.coord];
    while (frontier.length) {
      const next = new Map();
      for (const a of frontier) for (const [k, v] of best) {
        const [x, y] = k.split('|'); const b = x === a ? y : y === a ? x : null;
        if (!b || depth.has(b) || nodes.get(b).kind !== 'router' || v < 1) continue;
        if (!next.has(b) || v > next.get(b).v) next.set(b, { p: a, v });
      }
      for (const [b, o] of next) { parent.set(b, o.p); depth.set(b, depth.get(o.p) + 1); }
      frontier = [...next.keys()];
    }
    // Endgeräte hängen am Elternteil laut Nachbartabelle (Router bzw. Dongle)
    for (const n of nodes.values()) {
      if (n.kind !== 'end') continue;
      const c = (kids.get(n.id) || []).filter((x) => depth.has(x.p)).sort((a, b) => b.lqi - a.lqi)[0];
      if (c) { parent.set(n.id, c.p); depth.set(n.id, depth.get(c.p) + 1); }
    }
    const children = new Map();
    for (const [c, p] of parent) { const a = children.get(p) || []; a.push(c); children.set(p, a); }
    for (const a of children.values()) a.sort((x, y) => nodes.get(x).name.localeCompare(nodes.get(y).name));
    const leaves = (id) => { const c = children.get(id) || []; return c.length ? c.reduce((s, x) => s + leaves(x), 0) : 1; };
    const maxD = Math.max(1, ...depth.values());
    const place = (id, a0, a1) => {
      const n = nodes.get(id), r = (depth.get(id) || 0) * R, am = (a0 + a1) / 2;
      n.x = r * Math.cos(am); n.y = r * Math.sin(am); n.depth = depth.get(id);
      const c = children.get(id) || [], tot = leaves(id); let a = a0;
      for (const k of c) { const w = (a1 - a0) * leaves(k) / tot; place(k, a, a + w); a += w; }
    };
    place(mesh.coord, -Math.PI / 2, 1.5 * Math.PI);
    const free = [...nodes.values()].filter((n) => n.x === undefined);
    const edges = [];
    for (const [c, p] of parent) {
      const isEnd = nodes.get(c).kind === 'end';
      const fromParent = (kids.get(c) || []).find((x) => x.p === p);
      edges.push({ a: p, b: c, lqi: isEnd && fromParent ? fromParent.lqi : lq(p, c), tree: true });
    }
    const extra = [];
    for (const [k, v] of best) {
      const [x, y] = k.split('|');
      if (nodes.get(x).x === undefined || nodes.get(y).x === undefined) continue;
      if (parent.get(x) === y || parent.get(y) === x) continue;
      if (nodes.get(x).kind === 'end' || nodes.get(y).kind === 'end') continue;
      extra.push({ a: x, b: y, lqi: v, tree: false });
    }
    return { nodes, edges, extra, free, maxD, R };
  }

  function meshSvg() {
    const L = meshLayout(M.devices, MESH);
    const ext = L.maxD * L.R + 110;
    const freeH = L.free.length ? 70 + Math.ceil(L.free.length / 6) * 60 : 0;
    const W = ext * 2, H = ext * 2 + freeH;
    const P = (id) => L.nodes.get(id);
    const lines = [], labels = [], dots = [];
    const draws = meshAll ? [...L.extra, ...L.edges] : L.edges;
    for (const e of draws) {
      const A = P(e.a), B = P(e.b), sel = meshSel && (meshSel === e.a || meshSel === e.b);
      lines.push(sv('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, stroke: lqiColor(e.lqi), 'stroke-width': e.tree ? (sel ? 4 : 2.5) : 1, 'stroke-dasharray': e.tree ? null : '4 4', opacity: meshSel && !sel ? 0.25 : e.tree ? 0.9 : 0.55 }, sv('title', {}, `${A.name} ↔ ${B.name}: Verbindungs-LQI ${e.lqi}`)));
      if (e.tree) {
        const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
        labels.push(sv('text', { x: mx, y: my, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 11, fill: lqiColor(e.lqi), stroke: 'var(--card, #fff)', 'stroke-width': 3, 'paint-order': 'stroke', 'font-weight': 600 }, e.lqi));
      }
    }
    const nodeSvg = (n) => {
      const c = lqiColor(n.lqi, n.ok), sel = meshSel === n.id;
      const shape = n.kind === 'coord' ? sv('rect', { x: n.x - 14, y: n.y - 14, width: 28, height: 28, rx: 5, fill: '#3b6fd4' })
        : n.kind === 'router' ? sv('circle', { cx: n.x, cy: n.y, r: 14, fill: c })
          : sv('circle', { cx: n.x, cy: n.y, r: 11, fill: 'var(--card, #fff)', stroke: c, 'stroke-width': 4 });
      const nm = n.name.length > 18 ? n.name.slice(0, 17) + '…' : n.name;
      return sv('g', { style: 'cursor:pointer', onclick: () => { meshSel = meshSel === n.id ? '' : n.id; drawMesh(); }, opacity: meshSel && !sel && !draws.some((e) => (e.a === meshSel && e.b === n.id) || (e.b === meshSel && e.a === n.id)) ? 0.45 : 1 },
        sv('title', {}, `${n.name}${n.dev ? `\n${n.dev.manufacturer || ''} ${n.dev.model || ''}\nIEEE ${n.id}\nLQI ${n.lqi ?? '–'}${n.ok ? '' : ' (nicht erreichbar)'}` : ''}`),
        sel ? sv('circle', { cx: n.x, cy: n.y, r: 21, fill: 'none', stroke: '#3b6fd4', 'stroke-width': 2 }) : null, shape,
        n.kind !== 'coord' ? sv('text', { x: n.x, y: n.y + 4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: n.kind === 'router' ? '#fff' : c }, n.lqi ?? '–') : null,
        sv('text', { x: n.x, y: n.y + 30, 'text-anchor': 'middle', 'font-size': 13, fill: 'currentColor', stroke: 'var(--card, #fff)', 'stroke-width': 3, 'paint-order': 'stroke' }, nm),
        n.kind !== 'coord' ? sv('text', { x: n.x, y: n.y + 44, 'text-anchor': 'middle', 'font-size': 11, fill: c, 'font-weight': 700, stroke: 'var(--card, #fff)', 'stroke-width': 3, 'paint-order': 'stroke' }, n.ok ? 'LQI ' + (n.lqi ?? '–') : 'offline') : null);
    };
    for (const n of L.nodes.values()) if (n.x !== undefined) dots.push(nodeSvg(n));
    L.free.forEach((n, i) => { n.x = -ext + 70 + (i % 6) * ((ext * 2 - 140) / 5 || 1); n.y = ext + 50 + Math.floor(i / 6) * 60; dots.push(nodeSvg(n)); });
    const note = L.free.length ? sv('text', { x: -ext + 10, y: ext + 14, 'font-size': 12, fill: 'currentColor', opacity: 0.7 }, 'Ohne bekannte Verbindung (noch nicht gescannt, schlafend oder offline):') : null;
    return sv('svg', { viewBox: `${-ext} ${-ext} ${W} ${H}`, width: '100%', style: 'max-height:78vh;background:transparent;font-family:inherit;color:inherit' },
      ...[1, 2, 3, 4].filter((i) => i <= L.maxD).map((i) => sv('circle', { cx: 0, cy: 0, r: i * L.R, fill: 'none', stroke: 'currentColor', opacity: 0.08, 'stroke-dasharray': '3 6' })),
      lines, labels, note, dots);
  }

  function meshLoad(refresh) {
    meshBusy = true; drawMesh();
    return call('POST', 'mesh', { refresh: !!refresh }).then((r) => { MESH = r; if (refresh) toast('Karte aktualisiert'); }).catch(fail).finally(() => { meshBusy = false; drawMesh(); });
  }
  function drawMesh() { const n = document.getElementById('zg-mesh'); if (n) fill(n, meshBody()); }
  function meshBody() {
    if (meshBusy && !MESH) return h('div', { class: 'hint', style: 'margin:8px 0' }, 'Lade Mesh-Karte …');
    if (!MESH) return h('div', { class: 'hint', style: 'margin:8px 0' }, M.status === 'online' ? 'Keine Daten.' : 'Erst den Dongle verbinden.');
    const sel = meshSel && M.devices.find((d) => d.ieee === meshSel);
    return h('div', {},
      h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center;margin:6px 0' },
        h('button', { class: 'sm', disabled: meshBusy, onclick: () => { toast('Netz wird neu eingelesen – kann bis zu 2 Minuten dauern …'); meshLoad(true); } }, meshBusy ? 'Scanne …' : '↻ Neu scannen'),
        h('label', { class: 'row', style: 'gap:6px;align-items:center' }, h('input', { type: 'checkbox', checked: meshAll, onchange: (e) => { meshAll = e.target.checked; drawMesh(); } }), 'Alle Router-Verbindungen (gestrichelt)'),
        h('span', { class: 'hint' }, '■ Dongle · ● Router · ○ Batteriegerät · Zahl im Kreis und „LQI“ = Signalqualität des Geräts · Zahl auf der Linie = Verbindung zum übergeordneten Gerät')),
      h('div', { class: 'row', style: 'gap:12px;flex-wrap:wrap;font-size:.85em;margin-bottom:4px' },
        [['#2e9d5a', 'gut (≥ 100)'], ['#e0a020', 'mittel (50–99)'], ['#d04040', 'schwach (< 50)'], ['#8a8f98', 'offline']].map(([c, t]) => h('span', {}, h('span', { style: `display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};margin-right:4px` }), t))),
      sel ? h('div', { class: 'hint' }, `${sel.name}: LQI ${sel.lqi ?? '–'} · ${sel.manufacturer || ''} ${sel.model || ''} · zuletzt gesehen ${ago(sel.last_seen)}`) : null,
      meshSvg());
  }
  function meshCard() {
    return h('details', { class: 'card', style: 'padding:10px;margin:8px 0', open: meshOpen, ontoggle: (e) => { meshOpen = e.target.open; if (meshOpen && !MESH && !meshBusy) meshLoad(false); } },
      h('summary', { style: 'cursor:pointer' }, h('b', {}, '🕸 Mesh-Karte'), ' ', h('span', { class: 'hint' }, 'Wer hängt an wem – mit Signalqualität (LQI)')),
      h('div', { id: 'zg-mesh' }, meshOpen ? meshBody() : null));
  }

  function draw() {
    const el = box(); if (!el || !M) return;
    const list = M.devices.filter((d) => !fl || (d.name + ' ' + d.model + ' ' + d.manufacturer + ' ' + d.ieee).toLowerCase().includes(fl.toLowerCase()));
    const filt = h('input', { placeholder: 'Geräte filtern …', value: fl, style: 'max-width:240px', oninput: (e) => { fl = e.target.value; const pos = e.target.selectionStart; draw(); const n = box().querySelector('input[placeholder^="Geräte"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
    fill(el,
      h('div', { class: 'hint' }, 'Zigbee direkt über den ZHA-Kern – ohne Zigbee2MQTT. Einstellungen (Anschluss, Funkchip, Kanal …) unten bei „⚙ Einstellungen“.'),
      envCard(), dongleCard(), settingsCard(), joinCard(), meshCard(),
      h('div', { class: 'row sb', style: 'margin-top:6px;gap:8px;flex-wrap:wrap' }, h('b', {}, `Geräte (${M.devices.length})`), h('div', { class: 'row', style: 'gap:8px' }, M.devices.length > 6 ? filt : null, h('button', { class: 'sm', disabled: M.status !== 'online', onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Frage ab …'; call('POST', 'pollall', {}).then((r) => toast(`Abgefragt: ${r.polled} Werte${r.failed ? ', ' + r.failed + ' ohne Antwort' : ''}${r.skipped ? ', ' + r.skipped + ' Geräte übersprungen (Batterie/offline)' : ''}`)).catch(fail).finally(() => draw()); } }, '↻ Alle jetzt abfragen'))),
      list.length ? list.map(devCard) : h('div', { class: 'hint', style: 'margin:8px 0' }, M.status === 'online' ? 'Noch keine Geräte – oben „Anlernen“ öffnen.' : 'Erst den Dongle verbinden.'),
      backupCard(),
      M.events.length ? h('div', { style: 'margin-top:10px' }, h('b', {}, 'Ereignisse'), M.events.slice(0, 8).map((e) => h('div', { class: 'hint' }, `${when(e.t)} · ${e.txt}`))) : null,
      M.logs.length ? h('details', { style: 'margin-top:10px' }, h('summary', {}, 'Protokoll der Zigbee-Brücke'), M.logs.slice(0, 25).map((e) => h('div', { class: 'hint', style: e.level === 'error' ? 'color:var(--bad)' : '' }, `${when(e.t)} · ${e.msg}`))) : null);
    clearInterval(tick);
    if (M.join && M.join > Date.now()) tick = setInterval(() => { const n = document.getElementById('zg-cd'); if (!n) return clearInterval(tick); const s = Math.ceil((M.join - Date.now()) / 1000); if (s <= 0) { clearInterval(tick); M.join = 0; return draw(); } n.textContent = s + ' s'; }, 500);
  }

  HL.on('zigbee', (d) => { if (d.model) { M = d.model; draw(); } });
  HL.page('zigbee', {
    label: 'Zigbee direkt', icon: '📡',
    render(el) {
      el.append(h('h2', { class: 'page-title' }, '📡 Zigbee direkt'), h('div', { class: 'card', id: 'zg-box' }));
      call('GET', 'model').then((r) => { M = r; draw(); }).catch(fail);
      call('GET', 'backups').then((r) => { BK = r; draw(); }).catch(() => {});
    },
  });
})();

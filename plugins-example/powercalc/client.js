// Seite „Powercalc“: Geräte mit berechnetem Verbrauch, Gruppen, Bibliothek
(() => {
  const { h, fill, toast, fail, modal, fld } = HL;
  let M = null;
  const call = (m, sub, body) => HL.api('powercalc', m, sub, body);
  const box = () => document.getElementById('pc-box');
  const fw = (w) => (w === null || w === undefined ? '–' : w >= 1000 ? (w / 1000).toFixed(2) + ' kW' : (Math.round(w * 10) / 10) + ' W');
  const fk = (k) => (k === null || k === undefined ? '–' : (Math.round(k * 100) / 100).toFixed(2) + ' kWh');
  const TYPES = { fixed: 'Fest (eingeschaltet = feste Leistung)', linear: 'Linear (Leistung nach Wert, z. B. Helligkeit)', multi: 'Mehrfachschalter (Summe der eingeschalteten Geräte)', composite: 'Erweitert (JSON, Teile werden addiert)' };

  function edit(src, draft) {
    const e = JSON.parse(JSON.stringify(src || { id: '', name: '', room: '', dev: '', strategy: { type: 'fixed', power: 10 }, standby: 0, multiply: 1, dashboard: true, enabled: true }));
    if (draft) { if (draft.name && !e.name) e.name = draft.name; e.strategy = draft.strategy; e.standby = draft.standby; e.profile = draft.profile; }
    const s = e.strategy;
    const name = h('input', { value: e.name, placeholder: 'z. B. Stehlampe' }), room = h('input', { value: e.room || '', placeholder: 'Raum (optional)' });
    const dev = h('select', {}, h('option', { value: '' }, '– Quellgerät wählen –'), ...M.devices.map((d) => h('option', { value: d.id, selected: d.id === e.dev }, `${d.room ? d.room + ': ' : ''}${d.name}`)));
    const type = h('select', { onchange: () => { s.type = type.value; if (s.type === 'multi' && !s.items) s.items = []; if (s.type === 'composite' && !s.parts) s.parts = []; sub(); } }, ...Object.entries(TYPES).map(([k, l]) => h('option', { value: k, selected: s.type === k }, l)));
    const subEl = h('div', {});
    const standby = h('input', { type: 'number', min: 0, step: 'any', value: e.standby }), mult = h('input', { type: 'number', step: 'any', value: e.multiply });
    const dash = h('input', { type: 'checkbox', checked: e.dashboard !== false }), en = h('input', { type: 'checkbox', checked: e.enabled !== false });
    const nb = (v, on, ph, w = '90px') => h('input', { type: 'number', step: 'any', value: v === undefined ? '' : v, placeholder: ph, style: `width:${w}`, oninput: (ev) => on(ev.target.value === '' ? undefined : Number(ev.target.value)) });
    let json = null;
    function sub() {
      if (s.type === 'fixed') fill(subEl, fld('Leistung eingeschaltet (W)', nb(s.power, (v) => { s.power = v; }, 'W')));
      else if (s.type === 'linear') {
        const pts = Array.isArray(s.points) && s.points.length >= 2;
        const attr = h('input', { value: s.attr || 'brightness', style: 'width:140px', title: 'Zustandswert des Quellgeräts, z. B. brightness (0–100) oder value', oninput: (ev) => { s.attr = ev.target.value; } });
        fill(subEl, fld('Wert (Attribut)', attr),
          pts ? h('div', {}, h('div', { class: 'hint' }, 'Kalibrierpunkte: Wert → Leistung (W), zwischen den Punkten wird gerade verbunden.'),
            ...s.points.map((p, i) => h('div', { class: 'row', style: 'gap:6px;margin:3px 0' }, nb(p[0], (v) => { p[0] = v || 0; }, 'Wert'), '→', nb(p[1], (v) => { p[1] = v || 0; }, 'W'), h('button', { class: 'sm danger', onclick: () => { s.points.splice(i, 1); if (s.points.length < 2) { s.min = 0; s.max = 0; delete s.points; } sub(); } }, '✕'))),
            h('button', { class: 'sm', onclick: () => { s.points.push([100, s.points[s.points.length - 1][1]]); sub(); } }, '➕ Punkt'))
            : h('div', {}, h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' }, 'bei', nb(s.attrMin ?? 0, (v) => { s.attrMin = v; }, '0', '70px'), '=', nb(s.min, (v) => { s.min = v; }, 'W min', '80px'), 'W, bei', nb(s.attrMax ?? 100, (v) => { s.attrMax = v; }, '100', '70px'), '=', nb(s.max, (v) => { s.max = v; }, 'W max', '80px'), 'W'),
              h('button', { class: 'sm', style: 'margin-top:6px', onclick: () => { s.points = [[s.attrMin ?? 0, s.min || 0], [s.attrMax ?? 100, s.max || 0]]; sub(); } }, 'Kalibrierpunkte statt Min/Max')));
      } else if (s.type === 'multi') {
        fill(subEl, h('div', { class: 'hint' }, 'Jeder eingeschaltete Schalter trägt seine Leistung bei (z. B. Mehrfachsteckdose, Lichtgruppe).'),
          ...s.items.map((it, i) => h('div', { class: 'row', style: 'gap:6px;margin:3px 0;align-items:center' },
            h('select', { onchange: (ev) => { it.dev = ev.target.value; } }, h('option', { value: '' }, '– Gerät –'), ...M.devices.map((d) => h('option', { value: d.id, selected: d.id === it.dev }, `${d.room ? d.room + ': ' : ''}${d.name}`))),
            nb(it.power, (v) => { it.power = v || 0; }, 'W'), h('button', { class: 'sm danger', onclick: () => { s.items.splice(i, 1); sub(); } }, '✕'))),
          h('button', { class: 'sm', onclick: () => { s.items.push({ dev: '', power: 5 }); sub(); } }, '➕ Schalter'));
      } else {
        json = h('textarea', { rows: 8, style: 'width:100%;font-family:monospace', spellcheck: 'false' }, JSON.stringify(s, null, 1));
        fill(subEl, h('div', { class: 'hint' }, 'Teile mit type fixed, linear oder multi; die Leistungen werden addiert. Beispiel: {"type":"composite","parts":[{"type":"fixed","power":5},{"type":"linear","attr":"brightness","min":0,"max":10}]}'), json);
      }
    }
    sub();
    const el = h('div', { class: 'form' }, h('button', { class: 'sm', onclick: () => library(e) }, '📚 Aus der Powercalc-Bibliothek übernehmen'), e.profile ? h('div', { class: 'hint' }, 'Profil: ' + e.profile) : null,
      fld('Name', name), fld('Raum', room), fld('Quellgerät (Zustand an/aus, Helligkeit …)', dev), fld('Strategie', type), subEl,
      fld('Standby-Leistung (W, wenn aus)', standby), fld('Faktor (z. B. 2 für zwei gleiche Geräte)', mult),
      h('label', { class: 'row', style: 'gap:6px' }, dash, 'Im Energie-Dashboard anzeigen'), h('label', { class: 'row', style: 'gap:6px' }, en, 'Aktiv'));
    modal(src ? `„${src.name}“` : 'Gerät hinzufügen', el, [
      { label: 'Speichern', primary: true, onClick: async () => {
        let strat = s; if (s.type === 'composite' && json) { try { strat = JSON.parse(json.value); } catch { throw new Error('JSON ungültig'); } }
        M = await call('POST', 'entry', { id: e.id, name: name.value, room: room.value, dev: dev.value, strategy: strat, standby: Number(standby.value), multiply: Number(mult.value), dashboard: dash.checked, enabled: en.checked, profile: e.profile });
        draw(); toast('Gespeichert');
      } },
      ...(src ? [{ label: 'Löschen', danger: true, onClick: async () => { if (!confirm(`„${src.name}“ und die Sensoren löschen?`)) return false; M = await call('POST', 'entry-delete', { id: src.id }); draw(); } }] : []),
      { label: 'Abbrechen' }]);
  }
  function library(cur) {
    const q = h('input', { placeholder: 'Hersteller oder Modell, z. B. hue lct001', style: 'width:100%' }); const out = h('div', {});
    let t = null;
    const search = async () => {
      if (q.value.trim().length < 2) { fill(out); return; }
      fill(out, h('div', { class: 'hint' }, 'Suche …'));
      try {
        const r = await call('POST', 'library', { q: q.value });
        fill(out, r.results.length ? r.results.map((x) => h('div', { class: 'row', style: 'gap:6px;margin:4px 0;align-items:center' },
          h('span', { style: 'flex:1' }, h('b', {}, x.mn + ' '), x.name, h('span', { class: 'hint' }, ` · ${x.id} · ${x.type || ''} · ${x.strategy}`)),
          h('button', { class: 'sm', onclick: async () => {
            try { const d = await call('POST', 'library-import', { m: x.m, id: x.id }); if (d.note) toast(d.note); edit(cur.id ? cur : null, { ...d, name: d.name }); } catch (er) { fail(er); }
          } }, 'Übernehmen'))) : h('div', { class: 'hint' }, 'Nichts gefunden. Die Bibliothek wird von GitHub geladen (Internet nötig).'));
      } catch (er) { fill(out, h('div', { class: 'hint' }, 'Bibliothek nicht erreichbar: ' + er.message)); }
    };
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 400); });
    modal('Powercalc-Bibliothek', h('div', {}, q, out), [{ label: 'Schließen' }]);
  }
  const modalClose = () => { const b = document.querySelector('.modal .close, .modal-close'); if (b) b.click(); };
  function editGroup(src) {
    const g = JSON.parse(JSON.stringify(src || { id: '', name: '', members: [] })); const set = new Set(g.members);
    const name = h('input', { value: g.name, placeholder: 'z. B. Wohnzimmer' });
    const list = h('div', {}, ...M.entries.map((e) => h('label', { class: 'row', style: 'gap:6px' }, h('input', { type: 'checkbox', checked: set.has(e.id), onchange: (ev) => { if (ev.target.checked) set.add(e.id); else set.delete(e.id); } }), e.name)));
    modal(src ? `Gruppe „${src.name}“` : 'Gruppe hinzufügen', h('div', { class: 'form' }, fld('Name', name), fld('Geräte', list)), [
      { label: 'Speichern', primary: true, onClick: async () => { M = await call('POST', 'group', { id: g.id, name: name.value, members: [...set] }); draw(); } },
      ...(src ? [{ label: 'Löschen', danger: true, onClick: async () => { M = await call('POST', 'group-delete', { id: src.id }); draw(); } }] : []),
      { label: 'Abbrechen' }]);
  }
  function draw() {
    const el = box(); if (!el || !M) return;
    const cost = (k) => (M.price > 0 ? ` · ${(k * M.price).toFixed(2)} €` : '');
    fill(el,
      h('div', { class: 'card', style: 'padding:12px;margin:8px 0' }, h('b', {}, `Berechnet gesamt: ${fw(M.total.w)}`), h('div', { class: 'hint' }, `Heute ${fk(M.total.today)}${cost(M.total.today)} · Monat ${fk(M.total.month)}${cost(M.total.month)} · Die Geräte erscheinen im Energie-Dashboard unter „Einzelverbraucher“ (≈ = berechnet).`)),
      M.entries.length ? M.entries.map((e) => h('div', { class: 'card', style: 'padding:10px;margin:6px 0' },
        h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('b', { style: 'flex:1' }, e.name), h('span', { class: 'pill ' + (e.state === 'on' ? 'ok' : e.state === 'offline' || e.state === 'missing' ? 'bad' : '') }, e.state === 'missing' ? 'Quelle fehlt' : e.state || '–'), h('b', {}, fw(e.w)), h('button', { class: 'sm', onclick: () => edit(e) }, 'Bearbeiten')),
        h('div', { class: 'hint' }, `${e.srcName || (e.strategy.type === 'multi' ? 'Mehrfachschalter' : '–')} · Heute ${fk(e.today)}${cost(e.today)} · Gesamt ${fk(e.kwh)}`))) : h('div', { class: 'empty' }, 'Noch kein Gerät – unten hinzufügen.'),
      h('div', { class: 'row', style: 'gap:6px;margin:8px 0' }, h('button', { class: 'primary', onclick: () => edit(null) }, '➕ Gerät'), h('button', { onclick: () => library({ id: '' }) }, '📚 Aus Bibliothek')),
      h('h3', {}, 'Gruppen'), h('div', { class: 'hint' }, 'Summe mehrerer Geräte (Raum, Etage …) als eigene Sensoren. Gruppen werden im Energie-Dashboard nicht doppelt gezählt.'),
      ...M.groups.map((g) => h('div', { class: 'row', style: 'gap:8px;margin:4px 0;align-items:center' }, h('b', { style: 'flex:1' }, g.name), h('span', {}, `${fw(g.w)} · heute ${fk(g.today)}`), h('button', { class: 'sm', onclick: () => editGroup(g) }, 'Bearbeiten'))),
      h('button', { class: 'sm', onclick: () => editGroup(null) }, '➕ Gruppe'));
  }
  HL.on('powercalc', (d) => { if (d.model) { M = d.model; if (!document.querySelector('.modal')) draw(); } });
  HL.page('powercalc', {
    label: 'Powercalc', icon: '🧮',
    render(el) { el.append(h('h2', { class: 'page-title' }, '🧮 Powercalc'), h('div', { id: 'pc-box' })); call('GET', 'model').then((r) => { M = r; draw(); }).catch(fail); },
  });
})();

// Oberfläche: Karte mit Personen (Status, Akku, Tempo), Fahrtenliste mit Strecke, Unfall-Bestätigung, Live-Modus.
(() => {
  const { h, fill } = HL;
  const COLORS = ['#4c8dff', '#3ecf8e', '#ff9f43', '#e056fd', '#ff6b6b', '#2bcbba', '#f7b731'];
  const colorOf = (id) => { let n = 0; for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return COLORS[n % COLORS.length]; };
  const M = { lat: 47, lon: 14, z: 5, fitted: false, route: null };
  let people = []; let trips = []; let info = { hook: '', mqtt: false, encrypted: false, crash: false };
  let mapBox = null;

  const px = (lat, lon, z) => { const s = 256 * 2 ** z; const x = ((lon + 180) / 360) * s; const sin = Math.sin((lat * Math.PI) / 180); const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s; return [x, y]; };
  const ll = (x, y, z) => { const s = 256 * 2 ** z; const lon = (x / s) * 360 - 180; const n = Math.PI - (2 * Math.PI * y) / s; return [(Math.atan(Math.sinh(n)) * 180) / Math.PI, lon]; };

  const ago = (t) => { if (!t) return '–'; const s = Math.round((Date.now() - t) / 1000); if (s < 60) return 'gerade eben'; if (s < 3600) return `vor ${Math.round(s / 60)} min`; if (s < 86400) return `vor ${Math.round(s / 3600)} h`; return `vor ${Math.round(s / 86400)} Tagen`; };
  const dur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
  const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
  const pillClass = (s) => (s === 'fährt' || s === 'geht' ? 'ok' : s === 'kein Empfang' || s === 'Akku leer' ? 'bad' : '');

  function fit(w, hg) {
    const pts = M.route ? M.route.path : people.filter((p) => p.lat != null).map((p) => [p.lat, p.lon]);
    if (!pts.length) return;
    const la = pts.map((x) => x[0]); const lo = pts.map((x) => x[1]);
    const a = [Math.min(...la), Math.max(...la)]; const b = [Math.min(...lo), Math.max(...lo)];
    M.lat = (a[0] + a[1]) / 2; M.lon = (b[0] + b[1]) / 2;
    let z = 17;
    for (; z > 3; z--) { const p1 = px(a[1], b[0], z); const p2 = px(a[0], b[1], z); if (Math.abs(p2[0] - p1[0]) < w - 90 && Math.abs(p2[1] - p1[1]) < hg - 90) break; }
    M.z = z;
  }

  function draw() {
    const box = mapBox;
    if (!box || !box.isConnected) return;
    const w = box.clientWidth || 360; const hg = box.clientHeight || 360;
    if (!M.fitted) { fit(w, hg); M.fitted = true; }
    const z = M.z; const [cx, cy] = px(M.lat, M.lon, z);
    const ox = cx - w / 2; const oy = cy - hg / 2; const n = 2 ** z; const kids = [];
    for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + hg) / 256); ty++) {
      for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + w) / 256); tx++) {
        if (ty < 0 || ty >= n) continue;
        const xx = ((tx % n) + n) % n;
        kids.push(h('img', { src: `https://tile.openstreetmap.org/${z}/${xx}/${ty}.png`, alt: '', draggable: 'false', referrerpolicy: 'strict-origin-when-cross-origin', onerror: (e) => { e.target.style.visibility = 'hidden'; }, style: `left:${Math.round(tx * 256 - ox)}px;top:${Math.round(ty * 256 - oy)}px` }));
      }
    }
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'fl-svg');
    if (M.route && M.route.path.length > 1) {
      const pl = document.createElementNS(NS, 'polyline');
      pl.setAttribute('points', M.route.path.map((q) => { const [x, y] = px(q[0], q[1], z); return `${(x - ox).toFixed(1)},${(y - oy).toFixed(1)}`; }).join(' '));
      pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', colorOf(M.route.person)); pl.setAttribute('stroke-width', '4'); pl.setAttribute('stroke-linejoin', 'round'); pl.setAttribute('stroke-opacity', '.85');
      svg.appendChild(pl);
    }
    kids.push(svg);
    if (M.route) for (const [i, q] of [[0, M.route.path[0]], [1, M.route.path[M.route.path.length - 1]]]) { const [x, y] = px(q[0], q[1], z); kids.push(h('div', { class: 'fl-end', style: `left:${x - ox}px;top:${y - oy}px` }, i ? '⚑' : '●')); }
    for (const p of people) {
      if (p.lat == null) continue;
      const [x, y] = px(p.lat, p.lon, z);
      kids.push(h('div', { class: 'fl-pin' + (p.status === 'kein Empfang' || p.status === 'Akku leer' ? ' off' : ''), title: `${p.name} – ${p.status}`, style: `left:${x - ox}px;top:${y - oy}px;background:${colorOf(p.id)}` }, (p.name || '?').slice(0, 1).toUpperCase()));
    }
    kids.push(h('div', { class: 'fl-ctl' },
      h('button', { onclick: () => { M.z = Math.min(19, M.z + 1); draw(); } }, '+'),
      h('button', { onclick: () => { M.z = Math.max(3, M.z - 1); draw(); } }, '−'),
      h('button', { title: 'Alle zeigen', onclick: () => { M.route = null; M.fitted = false; drawTrips(); draw(); } }, '⌖')));
    kids.push(h('span', { class: 'fl-attr' }, '© OpenStreetMap'));
    box.replaceChildren(...kids);
  }

  function bindDrag(box) {
    let d = null;
    box.addEventListener('pointerdown', (e) => { if (e.target.closest('.fl-ctl')) return; d = { x: e.clientX, y: e.clientY, c: px(M.lat, M.lon, M.z) }; box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', (e) => {
      if (!d) return;
      const [la, lo] = ll(d.c[0] - (e.clientX - d.x), d.c[1] - (e.clientY - d.y), M.z);
      M.lat = Math.max(-80, Math.min(80, la)); M.lon = lo;
      cancelAnimationFrame(d.raf); d.raf = requestAnimationFrame(draw);
    });
    const end = () => { d = null; };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    box.addEventListener('wheel', (e) => { e.preventDefault(); M.z = Math.max(3, Math.min(19, M.z + (e.deltaY < 0 ? 1 : -1))); draw(); }, { passive: false });
  }

  const call = (method, sub, body) => HL.api('family-locator', method, sub, body);

  function drawPeople() {
    const box = document.getElementById('fl-people');
    if (!box) return;
    const crash = people.filter((p) => p.crash);
    fill(box,
      ...crash.map((p) => h('div', { class: 'fl-alert' },
        h('b', {}, `⚠ ${p.name}: ${p.crash.state === 'alarm' ? 'keine Antwort auf die Unfall-Abfrage' : 'Unfall-Abfrage läuft'}`),
        h('button', { class: 'primary sm', onclick: () => call('POST', `crash/${p.id}/ok`, {}).then(() => HL.toast('Notiert')).catch(HL.fail) }, 'Alles in Ordnung'))),
      people.length ? people.map((p) => h('div', { class: 'row sb fl-person', onclick: () => { if (p.lat != null) { M.route = null; M.lat = p.lat; M.lon = p.lon; M.z = Math.max(M.z, 15); M.fitted = true; draw(); } } },
        h('div', { class: 'row' }, h('span', { class: 'fl-dot', style: `background:${colorOf(p.id)}` }, (p.name || '?').slice(0, 1).toUpperCase()),
          h('div', {}, h('b', {}, p.name), h('div', { class: 'hint' }, `${ago(p.seen)}${p.acc != null ? ` · ±${p.acc} m` : ''}`))),
        h('div', { class: 'row' },
          h('span', { class: 'pill ' + pillClass(p.status) }, p.status + (p.vel && p.status !== 'steht' ? ` · ${p.vel} km/h` : '')),
          p.batt != null ? h('span', { class: 'hint', title: p.charging ? 'lädt' : '' }, `${p.charging ? '⚡' : '🔋'} ${p.batt} %`) : null,
          p.canWatch ? h('button', { class: 'sm', title: 'Standort 5 Minuten lang alle 10 Sekunden anfordern', onclick: (e) => { e.stopPropagation(); call('POST', `watch/${p.id}`, { minutes: 5 }).then(() => HL.toast('Live-Modus 5 min')).catch(HL.fail); } }, p.watching ? '● live' : '◉ live') : null)))
        : h('div', { class: 'empty' }, 'Noch keine Meldung. Unten die Einrichtung ansehen.'));
  }

  function drawTrips() {
    const box = document.getElementById('fl-trips');
    if (!box) return;
    fill(box, trips.length ? trips.map((t) => h('div', { class: 'row sb fl-trip' + (M.route && M.route.id === t.id ? ' sel' : ''), onclick: () => showTrip(t.id) },
      h('div', {},
        h('b', {}, `${t.kind === 'Fahrt' ? '🚗' : '🚶'} ${t.name}`),
        h('div', { class: 'hint' }, `${new Date(t.start).toLocaleString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${km(t.distM)} · ${dur(t.durS)}`),
        t.from.name || t.to.name ? h('div', { class: 'hint' }, `${t.from.name || '?'} → ${t.to.name || '?'}`) : null),
      h('div', { style: 'text-align:right' }, h('div', { class: 'hint' }, `Ø ${t.avgKmh} km/h`), h('div', { class: 'hint' }, `max ${t.maxKmh} km/h`),
        h('button', { class: 'sm danger', title: 'Löschen', onclick: (e) => { e.stopPropagation(); call('DELETE', `trip/${t.id}`).then((r) => { trips = r.trips; if (M.route && M.route.id === t.id) { M.route = null; M.fitted = false; draw(); } drawTrips(); }).catch(HL.fail); } }, '✕'))))
      : h('div', { class: 'empty' }, 'Noch keine Fahrten. Sie erscheinen, sobald sich jemand bewegt hat.'));
  }

  function showTrip(id) {
    call('GET', `trip/${id}`).then((t) => { M.route = { id: t.id, person: t.person, path: t.path }; M.fitted = false; draw(); drawTrips(); mapBox && mapBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }).catch(HL.fail);
  }

  function drawSetup() {
    const box = document.getElementById('fl-setup');
    if (!box) return;
    const url = location.origin + (info.hook || '') ;
    fill(box,
      h('b', {}, 'Einrichtung in OwnTracks'),
      h('ol', { class: 'hint', style: 'margin:8px 0 8px 18px' },
        info.mqtt
          ? [h('li', {}, 'Modus „MQTT“: Host = Adresse deines HomeLite-Brokers, Benutzer/Gerät frei wählbar (Thema owntracks/Benutzer/Gerät).')]
          : [h('li', {}, 'Modus „HTTP“, URL:'), h('li', { style: 'list-style:none' }, h('code', { style: 'word-break:break-all' }, url))],
        h('li', {}, 'Tracker-ID (2 Zeichen) setzen und in den Plugin-Einstellungen unter „Personen“ einem Namen zuordnen.'),
        h('li', {}, info.encrypted ? 'Verschlüsselung: in OwnTracks denselben Schlüssel eintragen (aktiv).' : 'Empfohlen: in OwnTracks unter Verschlüsselung einen Schlüssel setzen und ihn in den Plugin-Einstellungen eintragen.'),
        h('li', {}, 'Standortzugriff „Immer“, Modus „Bewegung“ für genaue Fahrten.')),
      h('div', { class: 'hint' }, 'Von außen nur über einen sicheren Zugang (z. B. Tailscale) erreichbar machen. Die Adresse enthält ein Geheimnis.'),
      info.mqtt ? null : h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'sm', onclick: () => { if (confirm('Neue Adresse erzeugen? Die alte gilt dann nicht mehr und die Handys müssen angepasst werden.')) call('POST', 'hook/regenerate', {}).then((r) => { info.hook = r.path; drawSetup(); HL.toast('Neue Adresse'); }).catch(HL.fail); } }, 'Adresse erneuern')));
  }

  const apply = (s) => { if (s.people) people = s.people; if (s.trips) trips = s.trips; if (s.hook !== undefined) info = { hook: s.hook, mqtt: s.mqtt, encrypted: s.encrypted, crash: s.crash }; drawPeople(); drawTrips(); drawSetup(); draw(); };
  HL.on('family-locator', (d) => { if (d.people) people = d.people; if (d.trips) trips = d.trips; drawPeople(); drawTrips(); draw(); });

  HL.page('family-locator', {
    label: 'Familie', icon: '👨‍👩‍👧',
    render(el) {
      mapBox = h('div', { class: 'fl-map' });
      el.append(h('div', { class: 'row sb' }, h('h2', { class: 'page-title' }, '👨‍👩‍👧 Familie')),
        h('div', { class: 'fl-grid' },
          h('div', { class: 'card fl-mapcard' }, mapBox),
          h('div', { class: 'card', id: 'fl-people' })),
        h('div', { class: 'card' }, h('b', {}, 'Fahrten'), h('div', { id: 'fl-trips' })),
        h('div', { class: 'card', id: 'fl-setup' }));
      bindDrag(mapBox);
      M.fitted = false;
      HL.api('family-locator', 'GET', 'state').then(apply).catch(HL.fail);
      setTimeout(draw, 50);
    },
  });
})();

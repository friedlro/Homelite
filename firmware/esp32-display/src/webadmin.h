#pragma once
// Einrichtungs-WLAN (Captive Portal) und Web-Admin-Seite des Panels. Wird von main.cpp eingebunden (nach den Zeichenfunktionen).
//  - Ohne gespeicherte WLAN-Daten oder wenn das WLAN nicht erreichbar ist, öffnet das Panel das WLAN "HomeLite-Panel"
//    (offen) und leitet alle Webseiten auf 192.168.4.1 um.
//  - Im Heimnetz ist dieselbe Seite unter http://<IP-des-Displays>/ erreichbar (Benutzer "admin", wenn ein Passwort gesetzt ist).
#include <WebServer.h>
#include <DNSServer.h>
#include <ESPmDNS.h>
#include <Update.h>


static WebServer web(80);
static DNSServer dnsSrv;
static uint32_t apSince = 0;
static uint32_t restartAt = 0;
static bool otaBad = false;
static size_t otaSize = 0;

// Fremde Webseiten dürfen nichts am Panel ändern: Browser schicken bei POST immer „Origin“ mit
static bool originOk() {
  String o = web.header("Origin");
  if (!o.length()) return true;
  int i = o.indexOf("://");
  return i > 0 && o.substring(i + 3).equalsIgnoreCase(web.hostHeader());
}

static bool authOk() {
  if (!originOk()) { web.send(403, "text/plain", "forbidden"); return false; }
  if (S.adminPass.length() == 0) return true;
  if (web.authenticate("admin", S.adminPass.c_str())) return true;
  web.requestAuthentication(BASIC_AUTH, "HomeLite Panel");
  return false;
}

static String jstr(const String& s) {
  String o = "\"";
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '"' || c == '\\') { o += '\\'; o += c; }
    else if ((uint8_t)c < 0x20) o += ' ';
    else o += c;
  }
  return o + "\"";
}

static String settingsJson(bool forExport) {
  String j = "{";
  auto s = [&](const char* k, const String& v) { j += "\"" + String(k) + "\":" + jstr(v) + ","; };
  auto n = [&](const char* k, long v) { j += "\"" + String(k) + "\":" + String(v) + ","; };
  s("ssid", S.ssid); n("static", S.useStatic); s("ip", S.ip); s("gw", S.gw); s("mask", S.mask); s("dns", S.dns);
  s("mhost", S.mqttHost); n("mport", S.mqttPort); s("muser", S.mqttUser); s("did", S.displayId); s("pre", S.prefix);
  n("theme", S.theme); n("lfrom", S.lightFrom); n("lto", S.lightTo); n("bright", S.bright); n("borders", S.borders);
  n("rot", S.rotation); n("safter", S.saverAfter); n("sbright", S.saverBright);
  n("lang", S.lang); s("tz", S.tz); s("ntp", S.ntp); n("h24", S.h24); n("dfmt", S.dateFmt);
  if (!forExport) {  // Passwörter werden nie an den Browser geschickt, nur ob eines gespeichert ist
    n("passSet", S.pass.length() > 0); n("mpassSet", S.mqttPass.length() > 0); n("apassSet", S.adminPass.length() > 0);
#if defined(PANEL_RGB)
    n("rgb", 1);
#else
    n("rgb", 0);
#endif
    String st = "{";
    st += "\"fw\":" + jstr(FW_VERSION) + ",\"ip\":" + jstr(apMode ? WiFi.softAPIP().toString() : WiFi.localIP().toString());
    st += ",\"wifi\":" + String(WiFi.status() == WL_CONNECTED ? 1 : 0) + ",\"rssi\":" + String(WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0);
    st += ",\"mqtt\":" + String(mqtt.connected() ? 1 : 0) + ",\"up\":" + String((uint32_t)(millis() / 1000)) + ",\"heap\":" + String(ESP.getFreeHeap());
    st += ",\"hash\":" + jstr(layoutOk ? layoutHash : String("")) + ",\"pages\":" + String(layoutOk ? nPages : 0);
    st += ",\"chip\":" + jstr(ESP.getChipModel()) + "}";
    j += "\"st\":" + st + ",";
  }
  j.remove(j.length() - 1);
  return j + "}";
}

// ---------- Seite ----------
static const char PAGE1[] PROGMEM = R"HLX(<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HomeLite Panel</title>
<style>
:root{--bg:#0e1424;--c:#18213a;--t:#e6eaf5;--s:#9aa6c4;--a:#3b7bf0;--g:#1e9650}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:15px system-ui,sans-serif}
header{padding:14px 16px;background:#161e36;font-size:18px;font-weight:600;display:flex;justify-content:space-between;align-items:center;gap:10px}
main{max-width:720px;margin:auto;padding:10px 12px 70px}
section{background:var(--c);border-radius:10px;padding:10px 14px 14px;margin:12px 0}
h2{margin:4px 0 6px;font-size:13px;color:var(--s);text-transform:uppercase;letter-spacing:.07em}
label{display:block;margin:10px 0 3px;color:var(--s);font-size:13px}
input,select{width:100%;padding:9px;border-radius:7px;border:1px solid #2c3a63;background:#0e1424;color:var(--t);font:inherit}
input[type=checkbox]{width:auto;margin-right:6px}input[type=range]{padding:0}
.r{display:flex;gap:8px}.r>div{flex:1}.cb{display:flex;align-items:center;margin:12px 0 2px;color:var(--t);font-size:15px}
button,.b{display:inline-block;padding:10px 16px;border:0;border-radius:8px;background:var(--a);color:#fff;font:inherit;cursor:pointer;margin:8px 8px 0 0;text-decoration:none}
.b2{background:#38466f}.bd{background:#b03a3a}.h{color:var(--s);font-size:12px;margin-top:4px}
#msg{position:fixed;left:0;right:0;bottom:0;padding:13px;background:var(--g);text-align:center;display:none;font-weight:600}
table{width:100%;border-collapse:collapse}td{padding:4px 0;color:var(--s)}td+td{color:var(--t);text-align:right}
</style></head><body>
<header><span>HomeLite Panel</span><select id="lg" style="width:auto"><option value="0">Deutsch</option><option value="1">English</option></select></header>
<main><form id="f" onsubmit="return false">
<section><h2 data-i="s_wifi"></h2>
<label data-i="ssid"></label><div class="r"><input name="ssid" id="ssid" list="nets" autocomplete="off"><button type="button" class="b2" id="scan" data-i="scan" style="margin:0"></button></div><datalist id="nets"></datalist>
<label data-i="pass"></label><input name="pass" type="password" autocomplete="new-password" data-ph="keep">
<label class="cb"><input type="checkbox" name="static" id="static"><span data-i="static"></span></label>
<div id="stat"><div class="r"><div><label data-i="ip"></label><input name="ip" placeholder="192.168.1.50"></div><div><label data-i="mask"></label><input name="mask" placeholder="255.255.255.0"></div></div>
<div class="r"><div><label data-i="gw"></label><input name="gw" placeholder="192.168.1.1"></div><div><label data-i="dns"></label><input name="dns" placeholder="192.168.1.1"></div></div></div>
</section>
<section><h2 data-i="s_hl"></h2>
<div class="r"><div style="flex:3"><label data-i="mhost"></label><input name="mhost" placeholder="192.168.1.10"></div><div><label data-i="mport"></label><input name="mport" type="number" min="1" max="65535"></div></div>
<div class="r"><div><label data-i="muser"></label><input name="muser" autocomplete="off"></div><div><label data-i="pass"></label><input name="mpass" type="password" autocomplete="new-password" data-ph="keep"></div></div>
<div class="r"><div><label data-i="did"></label><input name="did" maxlength="20"></div><div><label data-i="pre"></label><input name="pre" maxlength="24"></div></div>
<div class="h" data-i="hlhint"></div></section>
<section><h2 data-i="s_disp"></h2>
<label data-i="theme"></label><select name="theme"><option value="0" data-i="dark"></option><option value="1" data-i="light"></option><option value="2" data-i="auto"></option></select>
<div class="r" id="auto"><div><label data-i="lf"></label><input name="lfrom" type="number" min="0" max="23"></div><div><label data-i="lt"></label><input name="lto" type="number" min="0" max="23"></div></div>
<label><span data-i="bright"></span> <b id="bv"></b></label><input name="bright" id="bright" type="range" min="5" max="100">
<label data-i="borders"></label><select name="borders"><option value="0" data-i="b0"></option><option value="1" data-i="b1"></option><option value="2" data-i="b2"></option></select>
<div id="rotw"><label data-i="rot"></label><select name="rot"><option value="0">0°</option><option value="1">90°</option><option value="2">180°</option><option value="3">270°</option></select></div>
<label data-i="sa"></label><input name="safter" type="number" min="0" max="86400">
<label data-i="sb"></label><input name="sbright" type="number" min="-1" max="100"></section>
<section><h2 data-i="s_loc"></h2>
<label data-i="lang"></label><select name="lang"><option value="0">Deutsch</option><option value="1">English</option></select>
<label data-i="tzp"></label><select id="tzp"><option value="CET-1CEST,M3.5.0,M10.5.0/3">Wien / Berlin / Paris</option><option value="GMT0BST,M3.5.0/1,M10.5.0">London / Lissabon</option><option value="EET-2EEST,M3.5.0/3,M10.5.0/4">Athen / Helsinki</option><option value="MSK-3">Moskau</option><option value="EST5EDT,M3.2.0,M11.1.0">New York</option><option value="CST6CDT,M3.2.0,M11.1.0">Chicago</option><option value="MST7MDT,M3.2.0,M11.1.0">Denver</option><option value="PST8PDT,M3.2.0,M11.1.0">Los Angeles</option><option value="UTC0">UTC</option><option value="">…</option></select>
<label data-i="tz"></label><input name="tz">
<label data-i="ntp"></label><input name="ntp">
<label class="cb"><input type="checkbox" name="h24"><span data-i="h24"></span></label>
<label data-i="dfmt"></label><select name="dfmt"><option value="0">TT.MM.JJJJ / DD.MM.YYYY</option><option value="1">JJJJ-MM-TT / YYYY-MM-DD</option><option value="2">MM/TT/JJJJ / MM/DD/YYYY</option></select></section>
<section><h2 data-i="s_sys"></h2>
<label data-i="apass"></label><input name="apass" type="password" autocomplete="new-password" data-ph="keepa">
<label class="cb"><input type="checkbox" id="delpass"><span data-i="dpass"></span></label>
<div class="h" data-i="aphint"></div>
<button type="button" id="save" data-i="save"></button>
<a class="b b2" href="/export" data-i="exp"></a>
<label class="b b2" style="margin-top:8px"><span data-i="imp"></span><input type="file" id="imp" accept=".json" style="display:none"></label>
</section>
<section><h2 data-i="s_upd"></h2><div class="h" data-i="updhint"></div>
<input type="file" id="fw" accept=".bin"><button type="button" id="upd" data-i="upd"></button></section>
<section><h2 data-i="st"></h2><table id="stt"></table>
<button type="button" class="b2" id="rb" data-i="reboot"></button><button type="button" class="bd" id="fr" data-i="fact"></button></section>
</form></main><div id="msg"></div>
<script>var S=)HLX";

static const char PAGE2[] PROGMEM = R"HLX(;
var L={de:{s_wifi:'WLAN',ssid:'Netzwerkname (SSID)',scan:'Suchen',pass:'Passwort',keep:'(gespeichert – leer lassen zum Behalten)',static:'Feste IP-Adresse verwenden',ip:'IP-Adresse',mask:'Netzmaske',gw:'Gateway',dns:'DNS-Server',s_hl:'HomeLite',mhost:'MQTT-Server (Adresse von HomeLite)',mport:'Port',muser:'Benutzer',did:'Display-ID',pre:'Themenpräfix',hlhint:'Display-ID und Präfix wie in HomeLite → Displays bzw. in den Plugin-Einstellungen.',s_disp:'Anzeige',theme:'Darstellung',dark:'Dunkel',light:'Hell',auto:'Automatisch (nach Uhrzeit)',lf:'Hell ab (Uhr)',lt:'Dunkel ab (Uhr)',bright:'Helligkeit (%)',borders:'Kachelrahmen',b0:'Keine',b1:'Nur Schalter',b2:'Alle Kacheln',rot:'Ausrichtung',sa:'Bildschirmschoner nach (Sekunden, 0 = aus)',sb:'Helligkeit im Bildschirmschoner (%, -1 = unverändert)',s_loc:'Sprache & Zeit',lang:'Sprache',tzp:'Zeitzone',tz:'Zeitzone (POSIX-Text, nur ändern wenn nötig)',ntp:'Zeitserver (NTP)',h24:'24-Stunden-Format',dfmt:'Datumsformat',s_sys:'Zugang & Einstellungen',apass:'Neues Admin-Passwort (Benutzer: admin)',keepa:'(leer = unverändert)',dpass:'Passwort entfernen',aphint:'Ohne Passwort kann jeder im Heimnetz diese Seite öffnen.',save:'Speichern & Neustart',exp:'Einstellungen exportieren',imp:'Einstellungen importieren',s_upd:'Firmware-Update',updhint:'Nur die Datei …-update.bin wählen, nicht die Installer-Datei. Das Panel startet danach neu.',upd:'Update einspielen',st:'Status',reboot:'Neustart',fact:'Werkseinstellungen',ok:'Gespeichert – das Panel startet neu …',okimp:'Importiert – bitte prüfen und speichern',fail:'Fehler',wait:'Neustart … Seite lädt gleich neu',conf:'Wirklich alle Einstellungen löschen?',sf:'Firmware',sip:'Adresse',swifi:'WLAN-Signal',smqtt:'HomeLite (MQTT)',sup:'Laufzeit',sheap:'Freier Speicher',slay:'Layout',on:'verbunden',off:'nicht verbunden',scanning:'Suche …',nofile:'Bitte zuerst eine Datei wählen'},
en:{s_wifi:'WiFi',ssid:'Network name (SSID)',scan:'Scan',pass:'Password',keep:'(stored – leave empty to keep)',static:'Use a static IP address',ip:'IP address',mask:'Netmask',gw:'Gateway',dns:'DNS server',s_hl:'HomeLite',mhost:'MQTT server (HomeLite address)',mport:'Port',muser:'User',did:'Display ID',pre:'Topic prefix',hlhint:'Display ID and prefix as in HomeLite → Displays and the plugin settings.',s_disp:'Display',theme:'Appearance',dark:'Dark',light:'Light',auto:'Automatic (by time of day)',lf:'Light from (hour)',lt:'Dark from (hour)',bright:'Brightness (%)',borders:'Tile borders',b0:'None',b1:'Switches only',b2:'All tiles',rot:'Orientation',sa:'Screensaver after (seconds, 0 = off)',sb:'Screensaver brightness (%, -1 = unchanged)',s_loc:'Language & time',lang:'Language',tzp:'Time zone',tz:'Time zone (POSIX string, change only if needed)',ntp:'Time server (NTP)',h24:'24-hour clock',dfmt:'Date format',s_sys:'Access & settings',apass:'New admin password (user: admin)',keepa:'(empty = unchanged)',dpass:'Remove password',aphint:'Without a password everybody on your network can open this page.',save:'Save & restart',exp:'Export settings',imp:'Import settings',s_upd:'Firmware update',updhint:'Choose the …-update.bin file only, not the installer file. The panel restarts afterwards.',upd:'Install update',st:'Status',reboot:'Restart',fact:'Factory reset',ok:'Saved – the panel is restarting …',okimp:'Imported – please review and save',fail:'Error',wait:'Restarting … page reloads shortly',conf:'Really delete all settings?',sf:'Firmware',sip:'Address',swifi:'WiFi signal',smqtt:'HomeLite (MQTT)',sup:'Uptime',sheap:'Free memory',slay:'Layout',on:'connected',off:'not connected',scanning:'Scanning …',nofile:'Please choose a file first'}};
var $=function(q){return document.querySelector(q)},F=$('#f'),E=function(n){return F.querySelector('[name="'+n+'"]')};
function T(k){return (L[S.lang==1?'en':'de'][k])||k}
function msg(t,bad){var m=$('#msg');m.textContent=t;m.style.background=bad?'#b03a3a':'#1e9650';m.style.display='block';if(!bad)setTimeout(function(){m.style.display='none'},4000)}
function tr(){document.querySelectorAll('[data-i]').forEach(function(e){e.textContent=T(e.dataset.i)});
 E('pass').placeholder=S.passSet?T('keep'):'';E('mpass').placeholder=S.mpassSet?T('keep'):'';E('apass').placeholder=S.apassSet?T('keepa'):'';
 var s=S.st,r=[['sf',s.fw+' ('+s.chip+')'],['sip',s.ip],['swifi',s.wifi?s.rssi+' dBm':T('off')],['smqtt',s.mqtt?T('on'):T('off')],['sup',Math.floor(s.up/3600)+' h '+Math.floor(s.up%3600/60)+' min'],['sheap',Math.round(s.heap/1024)+' KB'],['slay',s.pages?s.pages+' / '+s.hash:'–']];
 $('#stt').innerHTML=r.map(function(x){return '<tr><td>'+T(x[0])+'</td><td>'+x[1]+'</td></tr>'}).join('')}
function fill(o){Object.keys(o).forEach(function(k){var e=F.querySelector('[name="'+k+'"]');if(!e||k=='pass'||k=='mpass'||k=='apass')return;if(e.type=='checkbox')e.checked=!!o[k];else e.value=o[k]})
 var p=$('#tzp');p.value=E('tz').value;if(p.value!=E('tz').value)p.value='';upd()}
function upd(){$('#stat').style.display=E('static').checked?'':'none';$('#auto').style.display=E('theme').value=='2'?'':'none';$('#rotw').style.display=S.rgb?'none':'';$('#bv').textContent=E('bright').value+' %'}
fill(S);E('lang').value=S.lang;$('#lg').value=S.lang;tr();
$('#lg').onchange=function(){S.lang=+this.value;E('lang').value=S.lang;tr()};E('lang').onchange=function(){S.lang=+this.value;$('#lg').value=S.lang;tr()};
$('#tzp').onchange=function(){if(this.value)E('tz').value=this.value};
E('static').onchange=E('theme').onchange=upd;
var lv;E('bright').oninput=function(){upd();clearTimeout(lv);var v=this.value;lv=setTimeout(function(){fetch('/live?b='+v).catch(function(){})},150)};
function body(){var p=new URLSearchParams();Array.prototype.forEach.call(F.elements,function(e){if(!e.name)return;if(e.type=='checkbox')p.set(e.name,e.checked?'1':'0');else if(e.type!='file'&&e.type!='button')p.set(e.name,e.value)});if($('#delpass').checked)p.set('delpass','1');return p}
function down(){msg(T('wait'));var n=0,t=setInterval(function(){fetch('/',{cache:'no-store'}).then(function(r){if(r.ok){clearInterval(t);location.reload()}}).catch(function(){});if(++n>40)clearInterval(t)},2500)}
$('#save').onclick=function(){fetch('/save',{method:'POST',body:body()}).then(function(r){if(!r.ok)throw 0;msg(T('ok'));setTimeout(down,3000)}).catch(function(){msg(T('fail'),1)})};
$('#rb').onclick=function(){fetch('/reboot',{method:'POST'}).then(function(){setTimeout(down,2500)})};
$('#fr').onclick=function(){if(confirm(T('conf')))fetch('/factory',{method:'POST'}).then(function(){setTimeout(down,3000)})};
$('#scan').onclick=function(){var b=this;b.textContent=T('scanning');fetch('/scan').then(function(r){return r.json()}).then(function(l){$('#nets').innerHTML=l.map(function(n){return '<option value="'+n.replace(/"/g,'&quot;')+'">'}).join('');b.textContent=T('scan');if(l.length)E('ssid').focus()}).catch(function(){b.textContent=T('scan')})};
$('#imp').onchange=function(){var f=this.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){try{var o=JSON.parse(rd.result);delete o.st;fill(o);S.lang=+E('lang').value;$('#lg').value=S.lang;tr();msg(T('okimp'))}catch(e){msg(T('fail'),1)}};rd.readAsText(f)};
$('#upd').onclick=function(){var f=$('#fw').files[0];if(!f){msg(T('nofile'),1);return}var x=new XMLHttpRequest();x.open('POST','/update');x.upload.onprogress=function(e){if(e.lengthComputable)msg(Math.round(e.loaded*100/e.total)+' %')};x.onload=function(){if(x.status==200){down()}else msg(T('fail'),1)};x.onerror=function(){msg(T('fail'),1)};var d=new FormData();d.append('firmware',f);x.send(d)};
</script></body></html>)HLX";

// ---------- Routen ----------
static void sendRoot() {
  if (!authOk()) return;
  web.sendHeader("Cache-Control", "no-store");
  web.setContentLength(CONTENT_LENGTH_UNKNOWN);
  web.send(200, "text/html", "");
  web.sendContent_P(PAGE1);
  web.sendContent(settingsJson(false));
  web.sendContent_P(PAGE2);
  web.sendContent("");
}

static String argS(const char* k, const String& cur) { return web.hasArg(k) ? web.arg(k) : cur; }
static int argI(const char* k, int cur, int lo, int hi) { return web.hasArg(k) ? constrain((int)web.arg(k).toInt(), lo, hi) : cur; }

static void handleSave() {
  if (!authOk()) return;
  S.ssid = argS("ssid", S.ssid); S.ssid.trim();
  if (web.arg("pass").length()) S.pass = web.arg("pass");
  S.useStatic = argI("static", S.useStatic, 0, 1) != 0;
  S.ip = argS("ip", S.ip); S.gw = argS("gw", S.gw); S.mask = argS("mask", S.mask); S.dns = argS("dns", S.dns);
  S.ip.trim(); S.gw.trim(); S.mask.trim(); S.dns.trim();
  S.mqttHost = argS("mhost", S.mqttHost); S.mqttHost.trim();
  S.mqttPort = argI("mport", S.mqttPort, 1, 65535);
  S.mqttUser = argS("muser", S.mqttUser);
  if (web.arg("mpass").length()) S.mqttPass = web.arg("mpass");
  String id = cleanId(argS("did", S.displayId)); if (id.length()) S.displayId = id;
  String pre = cleanPrefix(argS("pre", S.prefix)); if (pre.length()) S.prefix = pre;
  S.theme = argI("theme", S.theme, 0, 2); S.lightFrom = argI("lfrom", S.lightFrom, 0, 23); S.lightTo = argI("lto", S.lightTo, 0, 23);
  S.bright = argI("bright", S.bright, 5, 100); S.borders = argI("borders", S.borders, 0, 2); S.rotation = argI("rot", S.rotation, 0, 3);
  S.saverAfter = argI("safter", S.saverAfter, 0, 86400); S.saverBright = argI("sbright", S.saverBright, -1, 100);
  S.lang = argI("lang", S.lang, 0, 1);
  S.tz = argS("tz", S.tz); S.tz.trim(); if (!S.tz.length()) S.tz = TZ_INFO;
  S.ntp = argS("ntp", S.ntp); S.ntp.trim(); if (!S.ntp.length()) S.ntp = NTP_SERVER;
  S.h24 = argI("h24", S.h24, 0, 1) != 0; S.dateFmt = argI("dfmt", S.dateFmt, 0, 2);
  if (web.arg("delpass") == "1") S.adminPass = "";
  else if (web.arg("apass").length()) S.adminPass = web.arg("apass");
  settingsSave();
  web.send(200, "application/json", "{\"ok\":true}");
  restartAt = millis() + 1200;
}

static void handleExport() {
  if (!authOk()) return;
  web.sendHeader("Content-Disposition", "attachment; filename=\"homelite-panel-" + S.displayId + ".json\"");
  web.send(200, "application/json", settingsJson(true));
}

static void handleScan() {
  if (!authOk()) return;
  int n = WiFi.scanNetworks(false, false);
  String j = "[";
  for (int i = 0; i < n && i < 30; i++) {
    String s = WiFi.SSID(i);
    if (!s.length() || j.indexOf(jstr(s)) >= 0) continue;
    if (j.length() > 1) j += ",";
    j += jstr(s);
  }
  WiFi.scanDelete();
  web.send(200, "application/json", j + "]");
}

static void handleLive() {  // Helligkeit sofort ausprobieren (ohne zu speichern)
  if (!authOk()) return;
  S.bright = argI("b", S.bright, 5, 100);
  applyBacklight();
  web.send(200, "text/plain", "ok");
}

static void drawNotice(const String& a, const String& b) {
  tft.fillScreen(C_BG);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(C_TXT, C_BG);
  tft.drawString(ascii(a), SCR_W / 2, SCR_H / 2 - 14, 4);
  tft.setTextColor(C_SUB, C_BG);
  tft.drawString(ascii(b), SCR_W / 2, SCR_H / 2 + 20, 2);
}

static void handleUpdateDone() {
  if (!authOk()) return;
  bool ok = !otaBad && !Update.hasError() && otaSize > 0;
  web.send(ok ? 200 : 500, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
  if (ok) restartAt = millis() + 1500;
  else { saverOn = false; drawPage(); }
}

static void handleUpdateData() {
  if (!originOk()) return;
  if (S.adminPass.length() && !web.authenticate("admin", S.adminPass.c_str())) return;
  HTTPUpload& u = web.upload();
  if (u.status == UPLOAD_FILE_START) {
    otaBad = false; otaSize = 0;
    saverOn = true;  // keine Kacheln mehr zeichnen, solange das Update läuft
    drawNotice(TR("Update laeuft ...", "Updating ..."), TR("Bitte nicht ausschalten", "Do not power off"));
    if (!Update.begin(UPDATE_SIZE_UNKNOWN)) otaBad = true;
  } else if (u.status == UPLOAD_FILE_WRITE) {
    if (otaSize == 0 && u.currentSize > 0 && u.buf[0] != 0xE9) { otaBad = true; Update.abort(); }  // keine ESP32-Firmware
    if (!otaBad && Update.write(u.buf, u.currentSize) != u.currentSize) otaBad = true;
    otaSize += u.currentSize;
  } else if (u.status == UPLOAD_FILE_END) {
    if (!otaBad && !Update.end(true)) otaBad = true;
  } else if (u.status == UPLOAD_FILE_ABORTED) {
    Update.abort(); otaBad = true;
  }
}

static void startWeb() {
  static bool started = false;
  if (started) return;
  started = true;
  static const char* headers[] = {"Origin"};
  web.collectHeaders(headers, 1);
  web.on("/", HTTP_GET, sendRoot);
  web.on("/save", HTTP_POST, handleSave);
  web.on("/export", HTTP_GET, handleExport);
  web.on("/scan", HTTP_GET, handleScan);
  web.on("/live", HTTP_GET, handleLive);
  web.on("/reboot", HTTP_POST, []() { if (!authOk()) return; web.send(200, "text/plain", "ok"); restartAt = millis() + 800; });
  web.on("/factory", HTTP_POST, []() {
    if (!authOk()) return;
    cfgp.clear();
    web.send(200, "text/plain", "ok");
    restartAt = millis() + 800;
  });
  web.on("/update", HTTP_POST, handleUpdateDone, handleUpdateData);
  web.onNotFound([]() {  // Captive Portal: jede unbekannte Adresse führt zur Einrichtungsseite
    web.sendHeader("Location", String("http://") + (apMode ? WiFi.softAPIP().toString() : WiFi.localIP().toString()) + "/", true);
    web.send(302, "text/plain", "");
  });
  web.begin();
  String host = String("panel-") + S.displayId;
  if (MDNS.begin(host.c_str())) MDNS.addService("http", "tcp", 80);
}

static void startAp() {
  if (apMode) return;
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(AP_NAME);
  delay(200);
  dnsSrv.start(53, "*", WiFi.softAPIP());
  apMode = true;
  apSince = millis();
  startWeb();
  Serial.printf("Einrichtungs-WLAN '%s' aktiv: http://%s/\n", AP_NAME, WiFi.softAPIP().toString().c_str());
}

static void stopApIfDone() {  // Einrichtungs-WLAN schließen, sobald das Heimnetz wieder da ist und niemand verbunden ist
  if (!apMode || WiFi.status() != WL_CONNECTED || WiFi.softAPgetStationNum() > 0 || millis() - apSince < 30000) return;
  dnsSrv.stop();
  WiFi.softAPdisconnect(true);
  apMode = false;
  if (!saverOn) drawPage();
}

static void webLoop() {
  if (apMode) dnsSrv.processNextRequest();
  web.handleClient();
  if (restartAt && (int32_t)(millis() - restartAt) >= 0) { Serial.println("Neustart"); delay(100); ESP.restart(); }
  stopApIfDone();
}

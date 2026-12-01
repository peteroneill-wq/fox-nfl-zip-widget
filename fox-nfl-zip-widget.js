/*!
 * <fox-nfl-zip-widget> — "What NFL games can I watch in my area?" embed for FOX Sports articles.
 * One script tag, no dependencies, all styles inside Shadow DOM. Styled with FOX One web design tokens.
 *
 * Attributes (all optional):
 *   data-proxy-url    Base URL serving /api/games. Default: origin of this script.
 *   data-source       "auto" (default: proxy, falling back to direct) | "direct" (browser calls FOX APIs, no server) | "proxy"
 *   data-default-zip  ZIP to load when the reader has none saved.
 *   data-week         "two" (default: the next two NFL weekends) | "auto" (one weekend) | "current" | "next"
 *   data-sample       "1" forces clearly-labeled sample data.
 *   data-layout       "full" (default) | "compact" (stacked, no day headers/venue row; fixed-height iframe fallback) | "rail" (one horizontal row)
 *   data-fit          legacy: "viewport" makes the results list scroll inside the viewport height.
 * Events: "foxnflzip:select" (detail: game) when a chip is clicked.
 */
(function () {
  'use strict';
  if (customElements.get('fox-nfl-zip-widget')) return;

  var SCRIPT_ORIGIN = (function () { try { return new URL(document.currentScript.src).origin; } catch (e) { return location.origin; } })();
  var LS_KEY = 'foxNflZipWidget:lastZip';
  var FOXONE_NFL = 'https://www.fox.com/sports/football/nfl';
  var FONT_URL = 'https://www.fox.com/fonts/FoxSans-Variable.woff2'; // served with Access-Control-Allow-Origin: *
  var FAMILY = 'FNZW Fox Sans'; // namespaced so we never collide with / override a host page font

  // @font-face must live in the document (fonts are document-scoped, not shadow-scoped). This adds a namespaced
  // font family only — no selectors — so nothing on the host page changes.
  (function loadFont() {
    if (document.getElementById('fnzw-font')) return;
    var st = document.createElement('style'); st.id = 'fnzw-font';
    st.textContent = '@font-face{font-family:"' + FAMILY + '";src:url(' + FONT_URL + ') format("woff2");font-weight:100 900;font-style:normal;font-display:swap}';
    (document.head || document.documentElement).appendChild(st);
  })();

  /* FOX One tokens (from fox.com CSS / computed styles, Dec 2026):
     base-black #000 · basePrimary #1A1A1A · skeleton #121212 · skeleton-elevated #2A2A2A · baseWhite #F1F1F1
     white/70 rgba(241,241,241,.7) · baseTertiary #808080 · red #E60000 · accentBlue #00A8F0 · primary #FF4E00
     radius: tiles 8px · badges 2px · pill buttons 100px · focus: 2px solid accentBlue, offset 2px */
  var CSS = [
    ':host{all:initial;display:block;contain:content;max-width:100%;',
    '--fo-black:#2B2B2B;--fo-surface:#3A3A3A;--fo-skeleton:#333333;--fo-elevated:#4A4A4A;--fo-white:#F1F1F1;',
    '--fo-white-70:rgba(241,241,241,.72);--fo-white-50:rgba(241,241,241,.64);--fo-line:rgba(241,241,241,.1);',
    '--fo-red:#E60000;--fo-blue:#00A8F0;--fo-orange:#FF4E00;--fo-radius:8px;',
    'font-family:"' + FAMILY + '","Fox Sans",Helvetica,Arial,sans-serif;color:var(--fo-white);-webkit-font-smoothing:antialiased}',
    '*{box-sizing:border-box}',
    '.w{background:var(--fo-black);border-radius:var(--fo-radius);padding:16px;container-type:inline-size;display:flex;flex-direction:column}',
    '.hd{display:flex;align-items:center;gap:10px;margin-bottom:4px;flex-wrap:wrap}',
    '.wm{display:inline-flex;align-items:center;gap:3px;font-weight:800;font-size:17px;letter-spacing:-.02em;color:#fff;line-height:1}',
    '.wm span{background:#fff;color:#000;border-radius:100px;padding:2px 6px 2px;font-size:13px;letter-spacing:0}',
    'h2{margin:0;font-size:20px;line-height:24px;font-weight:500;color:var(--fo-white)}',
    '.sub{margin:2px 0 12px;font-size:14px;line-height:20px;color:var(--fo-white-70)}',
    'form{display:flex;gap:8px;margin-bottom:12px}',
    'input{flex:1;min-width:0;font:inherit;font-size:17px;font-weight:500;letter-spacing:.04em;height:48px;padding:0 16px;border:1px solid var(--fo-line);border-radius:var(--fo-radius);background:var(--fo-surface);color:var(--fo-white);outline:none}',
    'input::placeholder{color:#B0B0B0;letter-spacing:0}',
    'input:focus-visible{outline:2px solid var(--fo-blue);outline-offset:2px}',
    'input[aria-invalid="true"]{border-color:var(--fo-red)}',
    'button{font:inherit;font-weight:500;font-size:17px;line-height:22px;border:0;border-radius:100px;height:48px;padding:0 22px;background:#fff;color:#000;cursor:pointer;transition:background .2s}',
    'button:hover{background:var(--fo-white)}',
    'button:focus-visible,a:focus-visible{outline:2px solid var(--fo-blue);outline-offset:2px}',
    'button.link{background:none;color:#5CC8FF;height:auto;padding:0;font-size:14px;text-decoration:underline;border-radius:2px}',
    '#out{min-height:0}',
    '#out.fit{overflow-y:scroll;overscroll-behavior:contain;margin-right:-10px;padding-right:8px;position:relative}',
    /* always-visible scrollbar (custom WebKit scrollbars are never overlay-hidden); Firefox uses the standard properties */
    '#out.fit::-webkit-scrollbar{width:10px}',
    '#out.fit::-webkit-scrollbar-track{background:var(--fo-surface);border-radius:10px}',
    '#out.fit::-webkit-scrollbar-thumb{background:#9A9A9A;border-radius:10px;border:2px solid var(--fo-surface)}',
    '#out.fit::-webkit-scrollbar-thumb:hover{background:#C4C4C4}',
    '@supports (-moz-appearance:none){#out.fit{scrollbar-width:auto;scrollbar-color:#9A9A9A var(--fo-surface)}}',
    '#out.nofit{overflow:visible}',
    '.cue{position:sticky;bottom:0;z-index:2;display:flex;justify-content:center;align-items:flex-end;height:96px;margin-top:-96px;padding-bottom:10px;pointer-events:none;background:linear-gradient(rgba(43,43,43,0) 0,rgba(43,43,43,.85) 45%,var(--fo-black) 75%);transition:opacity .2s}',
    '.cue[hidden]{display:flex;opacity:0;visibility:hidden}',
    '.cuebtn{pointer-events:auto;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 20px;border-radius:100px;background:#fff;color:#000;font-size:15px;line-height:20px;font-weight:500;box-shadow:0 4px 16px rgba(0,0,0,.45)}',
    '.cuebtn:hover{background:var(--fo-white)}',
    '.cuebtn .arr{display:inline-block;font-size:17px}',
    '.cue.bounce .arr{animation:fnzwb .9s ease-in-out 3}',
    '@keyframes fnzwb{0%,100%{transform:translateY(0)}50%{transform:translateY(4px)}}',
    '.meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:13px;line-height:18px;color:var(--fo-white-70);margin:0 0 10px}',
    '.meta strong{color:var(--fo-white);font-weight:500;font-size:15px}',
    '.tag{display:inline-flex;align-items:center;border-radius:2px;padding:1px 6px;font-size:13px;line-height:16px;font-weight:700;text-transform:uppercase;background:var(--fo-elevated);color:var(--fo-white)}',
    '.tag.sample{background:rgba(255,78,0,.16);color:#FFB08A;box-shadow:inset 0 0 0 1px var(--fo-orange)}',
    '.tag.live{background:var(--fo-red);color:#fff}',
    '.wk{margin:2px 0 12px}',
    '.wkh{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 8px;position:sticky;top:0;background:var(--fo-black);padding:4px 0;z-index:1}',
    '.wkh h3{margin:0;font-size:17px;line-height:22px;font-weight:500;color:var(--fo-white)}',
    '.wkh h3 span{color:var(--fo-white-70);font-weight:400}',
    '.wkh small{font-size:13px;color:var(--fo-white-70);white-space:nowrap}',
    '.day{font-size:13px;line-height:18px;color:var(--fo-white-70);margin:8px 0 6px}',
    '.grid{display:grid;grid-template-columns:1fr;gap:6px}',
    '.compact .grid+.day+.grid{margin-top:6px}',
    /* compact chip: one row per team. Away row ends with kickoff/status; home row ends with network + station + Watch. */
    'a.chip{display:grid;grid-template-columns:20px minmax(0,1fr) auto auto;column-gap:10px;row-gap:4px;align-items:center;min-height:44px;text-decoration:none;color:inherit;background:var(--fo-surface);border-radius:var(--fo-radius);padding:8px 12px;transition:background .3s ease-out,transform .3s ease-out}',
    'a.chip:hover{background:var(--fo-elevated);transform:scale(1.01)}',
    'a.chip img.lg,a.chip .ph{width:20px;height:20px;object-fit:contain;display:block}',
    'a.chip .ph{border-radius:50%;background:var(--fo-elevated)}',
    '.tn{min-width:0;display:flex;align-items:baseline;gap:6px;white-space:nowrap;overflow:hidden}',
    '.tn b{font-size:15px;line-height:20px;font-weight:500}',
    '.tn small{font-size:13px;line-height:18px;color:var(--fo-white-70);overflow:hidden;text-overflow:ellipsis}',
    '.sc{font-size:17px;line-height:20px;font-weight:700;font-variant-numeric:tabular-nums;text-align:right;min-width:0}',
    '.sc:empty{width:0}',
    '.loser{color:var(--fo-white-50)!important}',
    '.poss{display:inline-block;width:0;height:0;border:4px solid transparent;border-right-color:var(--fo-red);margin-right:3px;vertical-align:middle}',
    '.rt{display:flex;align-items:center;justify-content:flex-end;gap:6px;font-size:13px;line-height:18px;color:var(--fo-white-70);white-space:nowrap}',
    '.rt img{height:12px;width:auto;display:block}',
    '.rt .tag{max-width:8em;overflow:hidden;text-overflow:ellipsis}',
    '.rt.final{color:var(--fo-white);font-weight:500}',
    '.go{color:var(--fo-white);font-weight:500;margin-left:2px}',
    '@container (max-width:360px){.rt .tag{display:none}}',
    '.msg{border-radius:var(--fo-radius);padding:14px 16px;font-size:15px;line-height:22px;color:var(--fo-white);background:var(--fo-surface)}',
    '.msg.err{box-shadow:inset 3px 0 0 var(--fo-red)}',
    '.msg.empty{font-size:14px;color:var(--fo-white-70);padding:12px 14px}',
    '.msg p{margin:0 0 6px}.msg p:last-child{margin:0}',
    '.msg a{color:#5CC8FF}',
    '.sk{height:64px;border-radius:var(--fo-radius);background:linear-gradient(90deg,var(--fo-skeleton) 25%,var(--fo-elevated) 37%,var(--fo-skeleton) 63%);background-size:400% 100%;animation:s 1.3s infinite}',
    '@keyframes s{0%{background-position:100% 50%}100%{background-position:0 50%}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}',
    '.ft{margin-top:10px;font-size:13px;line-height:18px;color:var(--fo-white-70);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}',
    '.ft a{color:var(--fo-white)}',
    /* compact layout used in fit (iframe) mode so two weekends fit in a 460px frame */
    '.compact .day,.compact .cta{display:none}',
    '.compact .wk{margin:0 0 10px}.compact .wkh{margin-bottom:4px;padding:2px 0}',
    '.compact .rt .d{display:inline}',
    '.rt .d{display:none}',
    /* rail layout: fixed-height iframes (no parent script). One horizontal row of chips; form collapses after a lookup. */
    '.rail .hd{margin-bottom:8px}.rail h2{font-size:17px;line-height:22px}',
    '.rail.has-res .hd,.rail.has-res form,.rail .ft{display:none}',
    '@container (max-width:360px){.rail h2{font-size:15px}.rail button[type=submit]{padding:0 16px}}',
    '.rail form{margin-bottom:8px}',
    '.rl-meta{display:none;align-items:center;gap:8px;margin:0 0 8px;font-size:13px;line-height:18px;color:var(--fo-white-70);min-width:0}',
    '.rail.has-res .rl-meta{display:flex}',
    '.rl-meta strong{color:var(--fo-white);font-weight:500;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '.rl-meta .sp{flex:1}',
    '.rl-meta a{color:var(--fo-white);white-space:nowrap}',
    '.rl-meta .link{white-space:nowrap;font-size:13px}',
    '@container (max-width:420px){.rl-meta a{display:none}.rl a.chip{width:210px}.rl .lab{width:84px}}',
    '.rail #out{overflow:visible}',
    '.rail .meta{display:none}',
    '.rl{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x proximity;padding-bottom:6px;scrollbar-width:thin;scrollbar-color:#666 transparent}',
    '.rl.more{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}',
    '.rl > *{flex:none;scroll-snap-align:start}',
    '.rl a.chip{width:300px}',
    '.rl a.chip:hover{transform:none}',
    '.rl .lab{width:92px;display:flex;flex-direction:column;justify-content:center;gap:2px;font-size:12px;line-height:16px;color:var(--fo-white-70);border-left:2px solid var(--fo-white);padding-left:8px}',
    '.rl .lab b{font-size:14px;line-height:18px;font-weight:500;color:var(--fo-white)}',
    '.rl .none{width:150px;display:flex;align-items:center;border-radius:var(--fo-radius);background:var(--fo-surface);padding:10px 12px;font-size:13px;line-height:18px;color:var(--fo-white-70)}',
    '.rl .sk{width:228px;height:84px}',
    '.rail .msg{padding:10px 12px;font-size:14px;line-height:20px}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
  ].join('\n');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtTime(iso) { // FOX One style "10:00a PST"
    var d = new Date(iso);
    var t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' AM', 'a').replace(' PM', 'p');
    var tz = (d.toLocaleTimeString('en-US', { timeZoneName: 'short' }).split(' ').pop()) || '';
    return t + ' ' + tz;
  }
  function fmtDay(iso) { return new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }); }
  function dayKey(iso) { var d = new Date(iso); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function fmtRange(w) {
    var o = { timeZone: 'America/New_York' };
    var s = new Date(w.start), e = new Date(new Date(w.end).getTime() - 7 * 3600e3);
    var sm = s.toLocaleDateString('en-US', Object.assign({ month: 'short' }, o)), em = e.toLocaleDateString('en-US', Object.assign({ month: 'short' }, o));
    var sd = s.toLocaleDateString('en-US', Object.assign({ day: 'numeric' }, o)), ed = e.toLocaleDateString('en-US', Object.assign({ day: 'numeric' }, o));
    return sm === em ? sm + ' ' + sd + '–' + ed : sm + ' ' + sd + ' – ' + em + ' ' + ed;
  }

  // ---------- Direct mode: call FOX's public web APIs straight from the browser (no proxy needed) ----------
  // ent.fox.com locator, api.fox.com/dtc PAPI and api.foxsports.com Bifrost all answer CORS preflights with
  // Access-Control-Allow-Origin: * and allow the x-fox-* / x-api-key headers, so this works from any origin.
  // Mirrors server.js buildLive(); keep the two in sync.
  var DIRECT = {
    foxApiKey: 'sVMTVogE67faKqBLOlZBVoYuay2FquzW', bifrostApiKey: 'jE7yBJVRNAwdDesMgTzTXUUSx1It41Fq',
    locator: 'https://ent.fox.com/locator/v1/location', papi: 'https://api.fox.com/dtc', container: '759259989953',
    bifrost: 'https://api.foxsports.com/bifrost/v1', foxOne: 'https://www.fox.com', appVersion: '3.102.0',
  };
  var dcache = {};
  function dget(url, headers, ttl, where) {
    var hit = dcache[url + (headers && headers['x-fox-dma'] || '')];
    if (hit && hit.exp > Date.now()) return hit.p;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, 9000);
    var p = fetch(url, { headers: Object.assign({ accept: 'application/json' }, headers || {}), signal: ctl && ctl.signal, credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error(where + ' HTTP ' + r.status); return r.json(); })
      .finally(function () { clearTimeout(t); });
    p.catch(function () { delete dcache[url + (headers && headers['x-fox-dma'] || '')]; });
    dcache[url + (headers && headers['x-fox-dma'] || '')] = { p: p, exp: Date.now() + ttl };
    return p;
  }
  var ETZ = 'America/New_York';
  function etParts(d) {
    var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: ETZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return { y: +p.year, m: +p.month, d: +p.day, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), h: +p.hour % 24, min: +p.minute };
  }
  function etToUtc(y, m, d, h) {
    var guess = Date.UTC(y, m - 1, d, h || 0);
    for (var i = 0; i < 2; i++) { var p = etParts(new Date(guess)); guess += Date.UTC(y, m - 1, d, h || 0) - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min); }
    return new Date(guess);
  }
  function weekendWindow(now, which) {
    var p = etParts(now);
    var offset = (p.wd >= 4 || p.wd <= 1) ? -((p.wd - 4 + 7) % 7) : (4 - p.wd);
    if (p.wd === 2 && p.h < 6) offset = -5;
    if (which === 'next') offset += 7;
    var thu = new Date(Date.UTC(p.y, p.m - 1, p.d + offset)), tue = new Date(thu.getTime() + 5 * 864e5);
    return { start: etToUtc(thu.getUTCFullYear(), thu.getUTCMonth() + 1, thu.getUTCDate(), 0), end: etToUtc(tue.getUTCFullYear(), tue.getUTCMonth() + 1, tue.getUTCDate(), 6) };
  }
  function labelFor(w, now) {
    var cur = weekendWindow(now, 'current').start.getTime(), s = w.start.getTime();
    if (s === cur) return { which: 'current', label: 'This weekend' };
    if (Math.abs(s - cur - 7 * 864e5) < 3 * 3600e3) return { which: 'next', label: 'Next weekend' };
    return { which: 'later', label: 'In two weeks' };
  }
  function pickWindows(now, week, hasGames) {
    var cur = weekendWindow(now, 'current'), nxt = weekendWindow(now, 'next'), list;
    var shift = function (w, days) { return weekendWindow(new Date(w.start.getTime() + days * 864e5 + 12 * 3600e3), 'current'); };
    if (week === 'current') list = [cur];
    else if (week === 'next') list = [nxt];
    else { var dw = etParts(now).wd, first = hasGames(cur) || dw === 4 || dw === 5 || dw === 6 ? cur : nxt; list = week === 'auto' ? [first] : [first, shift(first, 7)]; }
    return list.map(function (w) { return Object.assign({}, w, labelFor(w, now)); });
  }
  function eventEnd(e) { var t = Date.parse((e.epglisting && e.epglisting.end_time) || ''); return isFinite(t) ? t : Date.parse(e.event_start_date) + 3.5 * 3600e3; }
  function dteam(t, c) {
    if (!t) return null;
    return { abbr: t.abbreviation, name: t.display_name, shortName: t.short_name, logo: (t.images && t.images.primary) || (c && c.logoUrl) || null,
      record: c && c.record != null ? c.record : null, score: c && typeof c.score === 'number' ? c.score : null, hasPossession: !!(c && c.hasPossession), isLoser: !!(c && c.isLoser) };
  }
  function dchip(uri) {
    var id = String(uri || '').split('/').pop();
    if (!/^\d+$/.test(id)) return Promise.resolve(null);
    return dget(DIRECT.bifrost + '/nfl/scorechip/nfl' + id + '?apikey=' + DIRECT.bifrostApiKey, null, 30e3, 'bifrost').catch(function () { return null; });
  }
  function dgame(e, nowMs) {
    return dchip(e.sdevent_uri).then(function (chip) {
      var a = chip && chip.upperTeam, h = chip && chip.lowerTeam, start = Date.parse(e.event_start_date), end = eventEnd(e), status = 'pre';
      if (chip && (chip.eventStatus === 3 || /final/i.test(chip.statusLine || ''))) status = 'final';
      else if (chip && (chip.eventStatus === 1 || (chip.statusLine && a && typeof a.score === 'number'))) status = 'live';
      else if (!chip && nowMs >= start && nowMs < end) status = 'live';
      var net = e.networks_info && e.networks_info[0], loc = e.location;
      return { id: e.entity_id, title: e.display_name, start: new Date(start).toISOString(), end: new Date(end).toISOString(),
        network: e.network || (net && net.display_name) || null, networkLogo: net && net.images && (net.images.primary || net.images.secondary) || null,
        localStation: e.local_station_brand_name || null, status: status, statusLine: (chip && chip.statusLine) || null,
        away: dteam(e.left_team, a), home: dteam(e.right_team, h),
        venue: loc ? [loc.name, [loc.city, loc.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : null,
        foxOneUrl: DIRECT.foxOne + '/detail/event/' + encodeURIComponent(e.entity_id) + '/' + encodeURIComponent(e.canonical_name || (e.epglisting && e.epglisting.canonical_name) || 'event') };
    });
  }
  function directGames(zip, week) {
    var now = new Date(), nowMs = now.getTime();
    return dget(DIRECT.locator + '?zipcode=' + zip, { 'x-api-key': DIRECT.foxApiKey }, 864e5, 'locator').then(function (j) {
      var r = j && j.data && j.data.results && j.data.results[0];
      if (!r || !r.metro_code) throw new Error('locator returned no metro_code');
      var cby = null; try { cby = JSON.parse(atob(j.data.metadata['x-platform-location'])).m.cby; } catch (e) {}
      if (r.zip_code !== zip || (cby !== null && cby !== 'de_zipcode')) { var nf = new Error("We couldn't find ZIP " + zip + '.'); nf.notFound = true; throw nf; }
      var dma = String(r.metro_code);
      var hdrs = { 'x-fox-apikey': DIRECT.foxApiKey, 'x-fox-dma': dma, 'x-fox-zipcode': zip, 'x-fox-client': 'app_version:' + DIRECT.appVersion + ';os:web;os_version:;platform:web', 'x-fox-client-app-version': DIRECT.appVersion };
      var url = DIRECT.papi + '/product/user/container/v1/live-fav-geo-um/detail/' + DIRECT.container + '?context_id=' + encodeURIComponent('football/nfl/league/1') + '&context_type=league&page=1&size=50' +
        // PAPI filters by the X-Fox-DMA header but answers "Cache-Control: max-age=300, public" with no "Vary: X-Fox-DMA",
        // so browsers cache it by URL alone and would hand the first market's schedule to every later ZIP for 5 minutes.
        // Putting the DMA in the URL gives each market its own cache entry (the API ignores the extra param).
        '&dma=' + encodeURIComponent(dma);
      return dget(url, hdrs, 60e3, 'papi').then(function (pj) {
        if (pj && pj.status === false) throw new Error('papi error');
        var items = (pj && pj.data && pj.data.items || []).filter(function (e) { return e.type === 'EVENT' && e.league && e.league.entity_id === 'football/nfl/league/1'; });
        var up = items.filter(function (e) { return eventEnd(e) > nowMs; });
        var inWin = function (w) { return up.filter(function (e) { var s = Date.parse(e.event_start_date); return s >= w.start && s < w.end; }); };
        var wins = pickWindows(now, week, function (w) { return inWin(w).length > 0; });
        return Promise.all(wins.map(function (w) {
          return Promise.all(inWin(w).map(function (e) { return dgame(e, nowMs); })).then(function (gs) {
            gs.sort(function (x, y) { return x.start.localeCompare(y.start); });
            return Object.assign({}, w, { start: w.start.toISOString(), end: w.end.toISOString(), games: gs });
          });
        })).then(function (weekends) {
          return { source: 'live', via: 'direct', fetchedAt: now.toISOString(), zip: r.zip_code,
            market: { city: r.city, region: r.region, metroCode: dma, localStations: r.local_station_call_signs || [] },
            window: { which: week, start: weekends[0].start, end: weekends[weekends.length - 1].end }, weekends: weekends,
            games: [].concat.apply([], weekends.map(function (w) { return w.games; })) };
        });
      });
    });
  }

  class FoxNflZipWidget extends HTMLElement {
    constructor() { super(); this._root = this.attachShadow({ mode: 'open' }); this._timer = null; this._req = 0; }
    get proxy() { return (this.getAttribute('data-proxy-url') || SCRIPT_ORIGIN).replace(/\/+$/, ''); }
    get week() { return this.getAttribute('data-week') || 'two'; }
    get rail() { return this.getAttribute('data-layout') === 'rail'; }
    get compactLayout() { return this.getAttribute('data-layout') === 'compact'; }
    static get observedAttributes() { return ['data-layout', 'data-fit']; }
    attributeChangedCallback() { if (!this._mounted) return; this._setFit(this.getAttribute('data-fit') === 'viewport'); this._applyLayout(); if (this._last) this._render(this._last); else this._fit(); }
    _setFit(on) {
      var self = this; this._fitOn = on;
      this._out.classList.toggle('fit', on);
      if (!on) { this._out.style.maxHeight = ''; this._cueUpdate(); }
      if (on && !this._onResize) {
        this._onResize = function () { self._fit(); }; window.addEventListener('resize', this._onResize);
        this._out.addEventListener('scroll', function () { self._cueUpdate(); }, { passive: true });
      }
    }
    _applyLayout() {
      var w = this._root.querySelector('.w');
      w.classList.toggle('rail', this.rail); w.classList.toggle('compact', this.rail || this.compactLayout);
      if (!this.rail) w.classList.remove('has-res');
    }
    connectedCallback() {
      if (this._mounted) return; this._mounted = true;
      this._root.innerHTML = '<style>' + CSS + '</style>' +
        '<section class="w" aria-label="NFL games you can watch in your area">' +
        '<div class="hd"><span class="wm" aria-label="FOX One">FOX<span>ONE</span></span><h2>NFL games in your area</h2></div>' +
        '<p class="sub">Enter your ZIP to see which NFL games air in your local market over the next two weekends — then stream them on FOX One.</p>' +
        '<form novalidate><label class="sr" for="z">ZIP code</label>' +
        '<input id="z" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="Enter ZIP code" aria-describedby="out" />' +
        '<button type="submit">Find Games</button></form>' +
        '<div class="rl-meta"><span class="wm" aria-label="FOX One">FOX<span>ONE</span></span><strong id="loc"></strong><span class="sp"></span><button class="link" data-act="change" type="button">Change ZIP</button><a href="' + FOXONE_NFL + '" target="_blank" rel="noopener" aria-label="NFL on FOX One">FOX One ↗</a></div>' +
        '<div id="out" aria-live="polite"></div>' +
        '<div class="ft"><span>Local FOX market listings · times in your time zone</span><a href="' + FOXONE_NFL + '" target="_blank" rel="noopener">NFL on FOX One ↗</a></div>' +
        '</section>';
      this._form = this._root.querySelector('form');
      this._input = this._root.querySelector('input');
      this._out = this._root.querySelector('#out');
      var self = this;
      this._input.addEventListener('input', function () { self._input.value = self._input.value.replace(/\D/g, '').slice(0, 5); self._input.removeAttribute('aria-invalid'); });
      this._form.addEventListener('submit', function (e) { e.preventDefault(); self.lookup(self._input.value.trim()); });
      this._root.querySelector('.w').addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('a.chip');
        if (a && self._games) self.dispatchEvent(new CustomEvent('foxnflzip:select', { bubbles: true, composed: true, detail: self._games[+a.dataset.i] }));
        var b = e.target.closest && e.target.closest('[data-act]');
        if (b) { e.preventDefault(); if (b.dataset.act === 'cue') return self._cueGo(); if (b.dataset.act === 'retry') self.lookup(self._zip); if (b.dataset.act === 'sample') self.lookup(self._zip || '00000', { sample: true });
          if (b.dataset.act === 'change') { self._root.querySelector('.w').classList.remove('has-res'); self._last = null; self._out.innerHTML = ''; self._input.focus(); self._input.select(); } }
      });
      this._setFit(this.getAttribute('data-fit') === 'viewport');
      this._applyLayout();
      var saved = null; try { saved = localStorage.getItem(LS_KEY); } catch (e) {}
      var start = saved || this.getAttribute('data-default-zip');
      if (start && /^\d{5}$/.test(start)) { this._input.value = start; this.lookup(start); }
    }
    disconnectedCallback() { clearTimeout(this._timer); if (this._onResize) window.removeEventListener('resize', this._onResize); }
    _fit() { // keep the whole widget inside the iframe viewport; the results list scrolls
      if (!this._fitOn) return;
      var out = this._out, sec = this._root.querySelector('.w');
      out.style.maxHeight = 'none';
      var chrome = sec.getBoundingClientRect().height - out.getBoundingClientRect().height;
      out.style.maxHeight = Math.max(140, window.innerHeight - chrome - 1) + 'px';
      this._cueUpdate();
    }
    // "N more games ↓" cue: only when the results list actually overflows its scroll area.
    _cueUpdate() {
      var o = this._out, cue = o.querySelector('.cue'); if (!cue) return;
      var overflow = this._fitOn && o.scrollHeight - o.clientHeight > 4;
      var atEnd = o.scrollHeight - o.scrollTop - o.clientHeight <= 4;
      if (!overflow || atEnd) { cue.hidden = true; return; }
      var ob = o.getBoundingClientRect().bottom - 56, n = 0;
      o.querySelectorAll('a.chip').forEach(function (c) { if (c.getBoundingClientRect().top + 16 > ob) n++; });
      var btn = cue.querySelector('button');
      btn.firstChild.textContent = n ? n + ' more game' + (n === 1 ? '' : 's') : 'More games';
      btn.setAttribute('aria-label', (n ? n + ' more game' + (n === 1 ? '' : 's') : 'More games') + ' below. Scroll down');
      if (cue.hidden) { cue.hidden = false; if (!this._bounced) { this._bounced = true; cue.classList.add('bounce'); } }
    }
    _cueGo() {
      var o = this._out, ob = o.getBoundingClientRect(), stick = 0;
      var hdr = o.querySelector('.wkh'); if (hdr) stick = hdr.getBoundingClientRect().height;
      var els = o.querySelectorAll('.wkh, a.chip'), target = null;
      for (var i = 0; i < els.length; i++) { var r = els[i].getBoundingClientRect(); if (r.bottom > ob.bottom - 60) { target = els[i]; break; } }
      var top = target ? o.scrollTop + target.getBoundingClientRect().top - ob.top - (target.classList.contains('wkh') ? 0 : stick + 4) : o.scrollTop + o.clientHeight - 80;
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      o.scrollTo({ top: Math.max(top, o.scrollTop + 40), behavior: reduce ? 'auto' : 'smooth' });
      if (target && target.matches('a.chip')) setTimeout(function () { try { target.focus({ preventScroll: true }); } catch (e) {} }, reduce ? 0 : 400);
    }
    _set(html) {
      var self = this;
      this._out.innerHTML = html + '<div class="cue" hidden><button type="button" class="cuebtn" data-act="cue">More games <span class="arr" aria-hidden="true">↓</span></button></div>';
      this._out.scrollTop = 0; this._fit(); this._cueUpdate();
      requestAnimationFrame(function () { self._cueUpdate(); });
      this._out.querySelectorAll('img').forEach(function (im) { if (!im.complete) im.addEventListener('load', function () { self._cueUpdate(); }, { once: true }); });
    }
    _msg(html, err) { this._root.querySelector('.w').classList.remove('has-res'); this._set('<div class="msg' + (err ? ' err' : '') + '">' + html + '</div>'); }
    _loading() { this._set(this.rail ? '<div class="rl" aria-busy="true"><div class="sk"></div><div class="sk"></div><div class="sk"></div></div><span class="sr">Loading games…</span>'
      : '<div class="grid" aria-busy="true"><div class="sk"></div><div class="sk"></div></div><span class="sr">Loading games…</span>'); }

    lookup(zip, opts) {
      opts = opts || {};
      clearTimeout(this._timer);
      if (!/^\d{5}$/.test(zip || '')) {
        this._input.setAttribute('aria-invalid', 'true');
        return this._msg('<p><strong>Please enter a valid 5-digit US ZIP code.</strong></p>', true);
      }
      this._zip = zip;
      var sample = opts.sample || this.getAttribute('data-sample') === '1';
      var id = ++this._req, self = this;
      if (!opts.silent) this._loading();
      var mode = this.getAttribute('data-source') || 'auto'; // direct | proxy | auto (proxy, falling back to direct)
      var week = this.week;
      var proxyCall = function () {
        var url = self.proxy + '/api/games?zip=' + zip + '&week=' + encodeURIComponent(week) + (sample ? '&mock=1' + (self.getAttribute('data-sample-games') ? '&n=' + encodeURIComponent(self.getAttribute('data-sample-games')) : '') : '');
        return fetch(url, { headers: { accept: 'application/json' } })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
      };
      var directCall = function () {
        return directGames(zip, week).then(function (j) { return { ok: true, status: 200, j: j }; },
          function (e) { if (e.notFound) return { ok: false, status: 404, j: { message: e.message } }; throw e; });
      };
      var p = sample || mode === 'proxy' ? proxyCall()
        : mode === 'direct' ? directCall()
        : proxyCall().then(function (res) { return res.status >= 500 || !res.j || (!res.j.source && res.ok) ? directCall() : res; }, directCall);
      p.then(function (res) {
          if (id !== self._req) return;
          if (res.status === 400 || res.status === 404) {
            self._input.setAttribute('aria-invalid', 'true');
            return self._msg('<p><strong>' + esc((res.j && res.j.message) || 'ZIP code not found.') + '</strong></p><p>Check the ZIP and try again.</p>', true);
          }
          if (!res.ok) throw new Error((res.j && res.j.message) || 'HTTP ' + res.status);
          if (res.j.source === 'live') { try { localStorage.setItem(LS_KEY, zip); } catch (e) {} }
          self._render(res.j);
        })
        .catch(function (err) {
          if (id !== self._req) return;
          self._msg('<p><strong>We can’t load local listings right now.</strong></p><p>' + esc(err.message) + '</p>' +
            '<p><button class="link" data-act="retry">Try again</button>' + (mode === 'direct' ? '' : ' · <button class="link" data-act="sample">Preview with sample data</button>') + '</p>', true);
        });
    }

    _chip(g, i) {
      var day = '<span class="d">' + esc(new Date(g.start).toLocaleDateString('en-US', { weekday: 'short' })) + '</span>';
      var st = g.status === 'live' ? '<span class="rt"><span class="tag live">Live</span>' + esc(g.statusLine && !/^live$/i.test(g.statusLine) ? g.statusLine : '') + '</span>'
        : g.status === 'final' ? '<span class="rt final">' + esc(g.statusLine || 'Final') + '</span>'
        : '<span class="rt">' + day + esc(fmtTime(g.start)) + '</span>';
      var net = '<span class="rt">' + (g.networkLogo ? '<img src="' + esc(g.networkLogo) + '" alt="' + esc(g.network) + '" onerror="this.replaceWith(document.createTextNode(this.alt))">' : esc(g.network || '')) +
        (g.localStation ? '<span class="tag">' + esc(g.localStation) + '</span>' : '') + (g.status === 'final' ? '' : '<span class="go">Watch ›</span>') + '</span>';
      var showScore = g.status !== 'pre';
      function cells(t, right) {
        if (!t) return '';
        var lose = g.status === 'final' && t.isLoser ? ' loser' : '';
        return (t.logo ? '<img class="lg" src="' + esc(t.logo) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'ph\'}))">' : '<span class="ph"></span>') +
          '<div class="tn' + lose + '"><b>' + esc(t.shortName || t.abbr) + '</b>' + (t.record ? '<small>' + esc(t.record) + '</small>' : '') + '</div>' +
          '<span class="sc' + lose + '">' + (showScore && t.score != null ? (g.status === 'live' && t.hasPossession ? '<i class="poss" aria-label="possession"></i>' : '') + esc(t.score) : '') + '</span>' + right;
      }
      var when = g.status === 'pre' ? fmtDay(g.start) + ' ' + fmtTime(g.start) : (g.statusLine || g.status);
      var label = (g.away && g.away.name) + ' at ' + (g.home && g.home.name) + ', ' + when + ' on ' + (g.localStation || g.network || 'FOX') + '. Opens FOX One in a new tab.';
      return '<a class="chip" data-i="' + i + '" href="' + esc(g.foxOneUrl) + '" target="_blank" rel="noopener" aria-label="' + esc(label) + '">' +
        cells(g.away, st) + cells(g.home, net) + '</a>';
    }

    _render(d) {
      var self = this; this._last = d;
      if (this.rail) return this._renderRail(d);
      this._root.querySelector('.w').classList.remove('has-res');
      var weekends = d.weekends && d.weekends.length ? d.weekends : [{ label: 'This weekend', start: d.window.start, end: d.window.end, games: d.games || [] }];
      this._games = []; var idx = 0;
      var where = d.market ? esc(d.market.city) + (d.market.region ? ', ' + esc(d.market.region) : '') : '';
      var html = '<div class="meta">' + (d.source === 'sample' ? '<span class="tag sample">Sample data — not live</span>' : '') +
        '<strong>' + where + '</strong>' +
        (d.market && d.market.metroCode && d.source !== 'sample' ? '<span class="tag" title="Nielsen DMA">DMA ' + esc(d.market.metroCode) + '</span>' : '') + '</div>';
      weekends.forEach(function (w) {
        var n = w.games.length;
        html += '<section class="wk" aria-label="' + esc(w.label + ', ' + fmtRange(w)) + '"><div class="wkh"><h3>' + esc(w.label) + ' <span>· ' + esc(fmtRange(w)) + '</span></h3><small>' + n + (n === 1 ? ' game' : ' games') + '</small></div>';
        if (!n) { html += '<div class="msg empty">No NFL games on FOX in your market ' + (w.which === 'current' ? 'this weekend' : 'that weekend') + ' yet.</div></section>'; return; }
        var lastDay = null, open = false;
        w.games.forEach(function (g) {
          var k = dayKey(g.start);
          if (k !== lastDay) { if (open) html += '</div>'; html += '<div class="day">' + esc(fmtDay(g.start)) + '</div><div class="grid">'; open = true; lastDay = k; }
          self._games.push(g); html += self._chip(g, idx++);
        });
        if (open) html += '</div>';
        html += '</section>';
      });
      this._set(html);
      var soon = this._games.some(function (g) { return g.status === 'live' || (g.status === 'pre' && new Date(g.start) - Date.now() < 15 * 60e3 && new Date(g.end) > Date.now()); });
      if (soon && d.source === 'live') this._timer = setTimeout(function () { self.lookup(self._zip, { silent: true }); }, 60e3);
    }
  }
  FoxNflZipWidget.prototype._renderRail = function (d) {
    var self = this, w = this._root.querySelector('.w');
    var weekends = d.weekends && d.weekends.length ? d.weekends : [{ label: 'This weekend', start: d.window.start, end: d.window.end, games: d.games || [] }];
    this._games = []; var idx = 0;
    var loc = d.market ? d.market.city + (d.market.region ? ', ' + d.market.region : '') : '';
    this._root.getElementById('loc').textContent = (d.source === 'sample' ? 'SAMPLE DATA · ' : '') + loc + ' · ' + (d.zip || '');
    var html = '<div class="rl" role="list">';
    weekends.forEach(function (wk) {
      var n = wk.games.length;
      html += '<div class="lab" role="listitem"><b>' + esc(wk.label) + '</b><span>' + esc(fmtRange(wk)) + '</span><span>' + n + (n === 1 ? ' game' : ' games') + '</span></div>';
      if (!n) html += '<div class="none" role="listitem">No FOX games in your market yet.</div>';
      wk.games.forEach(function (g) { self._games.push(g); html += self._chip(g, idx++).replace('<a class="chip"', '<a role="listitem" class="chip"'); });
    });
    html += '</div>';
    w.classList.add('has-res');
    this._set(html);
    var rl = this._out.querySelector('.rl');
    var more = function () { rl.classList.toggle('more', rl.scrollWidth - rl.scrollLeft - rl.clientWidth > 4); };
    rl.addEventListener('scroll', more, { passive: true }); more();
    var soon = this._games.some(function (g) { return g.status === 'live' || (g.status === 'pre' && new Date(g.start) - Date.now() < 15 * 60e3 && new Date(g.end) > Date.now()); });
    if (soon && d.source === 'live') this._timer = setTimeout(function () { self.lookup(self._zip, { silent: true }); }, 60e3);
  };
  customElements.define('fox-nfl-zip-widget', FoxNflZipWidget);
})();

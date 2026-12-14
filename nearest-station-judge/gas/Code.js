// 最寄駅ジャッジ（駅／バス停）— サーバー側（Google Apps Script）
// 住所 → 座標: GAS標準の Maps.Geocoder（APIキー不要）
// 駅: HeartRails Express API ／ バス停: Photon（画面側のブラウザから検索）／ 徒歩ルート: GAS標準の Maps.DirectionFinder

// ===== 設定（ここを変えると挙動を調整できる） =====
const CONFIG = {
  STATION_API: 'https://express.heartrails.com/api/json?method=getStations&',
  CACHE_SEC: 21600,          // 検索結果を保存しておく秒数（6時間）
  POOL_SIZE: 20,             // 集める駅の数（上位5つで判定、残りは入力候補）
  WALK_TOP: 8,               // 徒歩ルートを調べる駅の数（直線距離の近い順）
  EST_FACTOR: 1.25,          // 徒歩ルートが取れないとき、直線距離に掛ける係数
  WALK_M_PER_MIN: 80,        // 推定時の歩く速さ（m/分）
  SEARCH_OFFSETS: [[0, 0], [.014, 0], [-.014, 0], [0, .017], [0, -.017]],   // 自宅と周囲4方向（約1.5km先）を同時に検索
  MODAL: { width: 1200, height: 760 },
};

// Webアプリとして開く
function doGet() {
  return page_().setTitle('最寄駅ジャッジ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

// スプレッドシートのメニューから開く（スプレッドシートに紐づけたスクリプトのときだけ有効）
function onOpen() {
  SpreadsheetApp.getUi().createMenu('最寄駅ジャッジ').addItem('開く', 'showModal').addToUi();
}
function showModal() {
  SpreadsheetApp.getUi().showModalDialog(page_().setWidth(CONFIG.MODAL.width).setHeight(CONFIG.MODAL.height), '最寄駅ジャッジ');
}

// 画面（index.html に styles.html と script.html を差し込む）
function page_() { return HtmlService.createTemplateFromFile('index').evaluate(); }
function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

// 住所 → 自宅座標。駅モードなら近くの駅も返す（徒歩ルートで並べ直し済み）
function nearby(address, mode) {
  const home = geocode_(address);
  if (mode === 'bus') return { home };

  const cache = CacheService.getScriptCache(), key = 'nb3_' + hash_(address), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const all = trainList_(home).sort((a, b) => a.km - b.km).slice(0, CONFIG.POOL_SIZE);
  if (!all.length) throw new Error('周辺に駅が見つかりませんでした');
  const list = walkList(home, all.slice(0, CONFIG.WALK_TOP)).sort((a, b) => a.km - b.km).concat(all.slice(CONFIG.WALK_TOP).map(est_));
  const out = { home, list };
  cache.put(key, JSON.stringify(out), CONFIG.CACHE_SEC);
  return out;
}

// 候補外の駅：駅名で検索して、自宅にいちばん近い同名駅
function station(name, lat, lng) {
  const home = { lat, lng };
  const hits = parse_(UrlFetchApp.fetch(CONFIG.STATION_API + 'name=' + encodeURIComponent(norm_(name)), { muteHttpExceptions: true }))
    .map(s => toSt_(home, s)).sort((a, b) => a.km - b.km);
  if (!hits.length) return null;
  const t = hits[0];
  t.lines = [...new Set(hits.filter(h => h.km - t.km < 0.5).map(h => h.lines[0]))];
  return t;
}

// 徒歩ルート（Google マップ）で距離と時間を出す。km は直線距離で受け取り、徒歩距離に置き換えて返す
// ルートが取れないときは直線距離から推定（est: true）
function walkList(home, arr) {
  const cache = CacheService.getScriptCache();
  return arr.map(s => {
    const key = 'wk_' + [home.lat, home.lng, s.lat, s.lng].map(n => (+n).toFixed(5)).join('_'), hit = cache.get(key);
    if (hit) return Object.assign({}, s, JSON.parse(hit));
    try {
      const leg = Maps.newDirectionFinder().setOrigin(home.lat, home.lng).setDestination(s.lat, s.lng)
        .setMode(Maps.DirectionFinder.Mode.WALKING).getDirections().routes[0].legs[0];
      const w = { line: s.km, km: leg.distance.value / 1000, min: Math.max(1, Math.round(leg.duration.value / 60)), est: false };
      cache.put(key, JSON.stringify(w), CONFIG.CACHE_SEC);
      return Object.assign({}, s, w);
    } catch (e) { return est_(s); }
  });
}
function est_(s) {
  const km = s.km * CONFIG.EST_FACTOR;
  return Object.assign({}, s, { line: s.km, km, min: Math.max(1, Math.round(km * 1000 / CONFIG.WALK_M_PER_MIN)), est: true });
}

function geocode_(address) {
  const cache = CacheService.getScriptCache(), key = 'gc_' + hash_(address), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const g = Maps.newGeocoder().setLanguage('ja').setRegion('jp').geocode(address);
  if (g.status !== 'OK' || !g.results.length) throw new Error('住所を特定できませんでした');
  const loc = g.results[0].geometry.location, home = { lat: loc.lat, lng: loc.lng };
  cache.put(key, JSON.stringify(home), CONFIG.CACHE_SEC);
  return home;
}

// 駅：自宅と周囲を同時に検索して候補を増やし、同じ駅名（路線違い）はまとめる
function trainList_(home) {
  const resps = UrlFetchApp.fetchAll(CONFIG.SEARCH_OFFSETS.map(([dy, dx]) =>
    ({ url: CONFIG.STATION_API + 'x=' + (home.lng + dx) + '&y=' + (home.lat + dy), muteHttpExceptions: true })));
  return mergeStations_(home, resps.map(parse_));
}
function mergeStations_(home, groups) {
  const byName = {};
  groups.forEach(g => g.forEach(s => {
    const st = toSt_(home, s), cur = byName[st.name];
    if (!cur) byName[st.name] = st;
    else {
      if (cur.lines.indexOf(s.line) < 0) cur.lines.push(s.line);
      if (st.km < cur.km) Object.assign(cur, { lat: st.lat, lng: st.lng, km: st.km });
    }
  }));
  return Object.values(byName);
}

function parse_(resp) {
  try { const j = JSON.parse(resp.getContentText()); return (j.response && j.response.station) || []; }
  catch (e) { return []; }
}

function toSt_(home, s) {
  return { name: s.name, lat: +s.y, lng: +s.x, km: dist_(home.lat, home.lng, +s.y, +s.x), lines: [s.line] };
}

// 2点間の直線距離（km）
function dist_(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lng2 - lng1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8));
}
function norm_(s) { return String(s).normalize('NFKC').replace(/\s/g, '').replace(/駅$/, ''); }

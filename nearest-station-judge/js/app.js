  const $ = id => document.getElementById(id);
  // ===== 設定（ここを変えると挙動を調整できる） =====
  const CONFIG = {
    TH: { train:{ near:0.3, ok:1.0 }, bus:{ near:0.1, ok:0.3 } },   // 判定の基準（最短との差 km）：near 以内＝ほぼ最寄、ok 以内＝まぁ許せる
    WALK_TOP: 8,                    // 徒歩ルートを調べる件数（近い順）
    EST_FACTOR: 1.25,               // 徒歩ルートが取れないとき、直線距離に掛ける係数
    WALK_M_PER_MIN: 80,             // 推定時の歩く速さ（m/分）
    BUS_RADII_KM: [1, 2, 3],        // バス停を探す半径（5件見つかるまで広げる）
    PHOTON: 'https://photon.komoot.io/',
    TRAIN_KMH: 45, STOP_MIN: 0.5, XFER_MIN: 5,   // 到着駅までの目安：走る速さ・1駅の停車・乗換1回の時間（分）
    ROUTE_TH: { best:1, near:3, ok:6 },          // 合計時間の判定（最速との差 分）
  };
  const INK = '#1f3b2c', PINK = '#ff5fa2', COLORS = ['#ff8a3d', '#4cc3ff', '#b97cff', '#ff5f7e', '#20c997', '#9aa5a0'];
  const C = 700, TH = CONFIG.TH;
  let mode = 'train';
  const SFX = () => mode === 'bus' ? '' : '駅', WORD = () => mode === 'bus' ? 'バス停' : '駅';
  const fmt = km => km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(2) + 'km';
  const walkTxt = x => '🚶' + (x.est ? '約' : '') + x.min + '分';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
  const norm = s => String(s).normalize('NFKC').replace(/\s/g, '').replace(/(駅|バス停|停留所|停留場)$/, '');
  const call = (fn, ...a) => window.WEB_API[fn](...a);   // データ取得は js/api.js（ブラウザから直接、無料のサービスに問い合わせる）
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let fast = false, speed = 1, lastKey = '', lastText = '';   // 演出スキップ／2回目以降は半分の時間
  const T = ms => fast ? 0 : ms * speed;
  document.addEventListener('visibilitychange', () => document.body.classList.toggle('paused', document.hidden));
  function toast(msg) {
    const t = $('toast'); t.textContent = msg;
    if (t.showPopover) { if (!t.matches(':popover-open')) t.showPopover(); clearTimeout(t._h); t._h = setTimeout(() => t.hidePopover(), 1600); }
  }

  function countUp(root) {   // 数字を0から数え上げる（動きを控える設定では即表示）
    if (reduce) return;
    root.querySelectorAll('[data-n]').forEach(el => {
      const n = +el.dataset.n, dp = n % 1 ? 2 : 0, t0 = performance.now();
      (function f(t) { const k = Math.min(1, (t - t0) / 700); el.textContent = (n * (1 - (1 - k) ** 3)).toFixed(dp); if (k < 1) requestAnimationFrame(f); })(t0);
    });
  }
  // オリジナルのドット絵キャラ（12×16）
  const PAL = { h:'#ffcf3f', H:'#f0a92b', b:'#2d3a8c', s:'#ffe0c7', e:'#3b2a4a', w:'#fff', p:'#ff9db5',
                m:'#e8577a', c:'#ff6fa5', d:'#e04f8a', j:'#4fd1b5', o:'#fff' };
  const PIX = ['...hHhhHh...', '..hhhhhhhh..', '.HhhHhhHhhH.', '.bbbbbbbbbb.', 'bbssssssssbb', 'bsewssssewsb',
               'bseesssseesb', 'bpsssmmssspb', '.bssssssssb.', '..cccccccc..', '.cccwccwccc.', 'scccccccccds',
               '..cccccccd..', '..jjjjjjjj..', '..jjj..jjj..', '.ooo....ooo.'];
  const PIX_SIDE = ['...hHhhHh...', '..hhhhhhhhh.', '.HhhHhhHhhH.', '.bbbbbbbbbb.', 'bbbbbssssss.', 'bbbbbsssews.', 'bbbbbsssees.', 'bbbbbsspssm.',
                    '.bbbbssssss.', '...ccccccc..', '...cccwccc..', '...ccccccs..', '...cccccdd..', '...jjjjjj...', '..jjj..jjj..', '.ooo....ooo.'];   // 右向き
  const PIX_BACK = PIX.map((r, y) => y >= 4 && y <= 7 ? 'bbbbbbbbbbbb' : y === 10 ? '.cccccccccc.' : r);   // 後ろ姿
  function chara(px, rows = PIX) {
    let r = '';
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PAL[ch]}"/>`; }));
    return `<svg width="${12 * px}" height="${16 * px}" viewBox="0 0 12 16" shape-rendering="crispEdges">${r}</svg>`;
  }
  $('heroChara').innerHTML = chara(4);
  $('spChara').innerHTML = chara(6);
  const hideSplash = () => { $('splash').classList.add('out'); setTimeout(() => $('splash').remove(), 500); };
  $('splash').addEventListener('click', hideSplash);
  Promise.all([document.fonts.ready, sleep(reduce ? 0 : 1000)]).then(hideSplash);
  const say = t => { const b = $('bubble'); b.textContent = t; b.classList.remove('say'); void b.offsetWidth; b.classList.add('say'); };

  const HOUSE = `<svg class="house" width="76" height="72" viewBox="0 0 76 72" stroke="${INK}" stroke-width="3" stroke-linejoin="round">
    <rect x="10" y="32" width="56" height="36" rx="4" fill="#fff6dc"/><path d="M4 36 L38 6 L72 36 Z" fill="#ff6b6b"/>
    <rect x="31" y="46" width="14" height="22" rx="3" fill="#ffb347"/><rect x="15" y="42" width="12" height="11" rx="2" fill="#7fd8ff"/>
    <rect x="50" y="42" width="12" height="11" rx="2" fill="#7fd8ff"/><rect x="52" y="12" width="8" height="14" fill="#ff6b6b"/></svg>`;

  // ---- 架空のポップな地図（草地・小道・池・木・花）。一度だけ描く ----
  // 3次ベジェ曲線上の点（線路・小道の上に木を置かないため／バス停を道沿いに置くため）
  const bez = (p, t) => [0, 1].map(k => (1 - t) ** 3 * p[0][k] + 3 * (1 - t) ** 2 * t * p[1][k] + 3 * (1 - t) * t ** 2 * p[2][k] + t ** 3 * p[3][k]);
  const ROADS = [[[-50, 380], [500, 560], [900, 300], [1450, 520]], [[300, 1450], [420, 900], [980, 1000], [1100, -50]]];
  const RAIL = [[-60, 900], [420, 780], [900, 960], [1460, 720]];   // 家のすぐ下を横切る線路
  const BUS_PT = [846, 706];   // 道沿いのバス停（立てて置く）
  const BUS_STOP = `<svg width="40" height="92" viewBox="0 0 40 92" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
    <ellipse cx="20" cy="88" rx="16" ry="4" fill="#0002" stroke="none"/><rect x="11" y="80" width="18" height="8" rx="2" fill="#6b7280"/>
    <rect x="18" y="30" width="4" height="52" fill="#9aa3ad"/><rect x="8" y="38" width="24" height="30" rx="2" fill="#fff"/>
    <path d="M13 45h14M13 50h14M13 55h14M13 60h14" stroke="#9aa3ad" stroke-width="2"/>
    <circle cx="20" cy="18" r="16" fill="#ef6f50"/><rect x="5" y="13" width="30" height="10" fill="#fff" stroke="none"/>
    <text x="20" y="21.5" text-anchor="middle" font-size="9" font-weight="800" fill="${INK}" stroke="none" font-family="sans-serif">BUS</text></svg>`;

  function drawDeco() {
    let s = 1234567;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * R();
    const d = p => `M${p[0]} C${p[1]} ${p[2]} ${p[3]}`;
    const near = (x, y) => Math.hypot(x - BUS_PT[0], y - BUS_PT[1]) < 50 || [...ROADS, RAIL].some(p => Array.from({ length: 41 }, (_, i) => bez(p, i / 40)).some(([px, py]) => Math.hypot(x - px, y - py) < 60));
    let g = '';
    for (let i = 0; i < 14; i++) g += `<ellipse cx="${rr(0, 1400)}" cy="${rr(0, 1400)}" rx="${rr(60, 160)}" ry="${rr(40, 110)}" fill="#7fd45a" opacity=".7"/>`;
    ROADS.forEach(p => g += `<path d="${d(p)}" fill="none" stroke="#d9b56f" stroke-width="46" stroke-linecap="round"/><path d="${d(p)}" fill="none" stroke="#f6dfa4" stroke-width="36" stroke-linecap="round"/>`);
    // 線路（砂利・枕木・2本のレール）
    g += `<path d="${d(RAIL)}" fill="none" stroke="#cbbda5" stroke-width="44"/><path d="${d(RAIL)}" fill="none" stroke="#8a6a48" stroke-width="32" stroke-dasharray="6 12"/>
      <path d="${d(RAIL)}" fill="none" stroke="#5f6670" stroke-width="20"/><path d="${d(RAIL)}" fill="none" stroke="#cbbda5" stroke-width="12"/>
      <path d="${d(RAIL)}" fill="none" stroke="#8a6a48" stroke-width="12" stroke-dasharray="6 12"/>`;
    [[1080, 1080, 120, 80], [260, 260, 90, 60]].forEach(([x, y, a, b]) =>
      g += `<ellipse cx="${x}" cy="${y}" rx="${a + 10}" ry="${b + 10}" fill="#d9b56f"/><ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#4cc3ff"/>
            <ellipse cx="${x - a * .3}" cy="${y - b * .3}" rx="${a * .35}" ry="${b * .2}" fill="#bdeeff"/>`);
    [[1150, 250], [180, 1120], [600, 1250]].forEach(([x, y]) =>
      g += `<rect x="${x}" y="${y + 14}" width="120" height="90" rx="10" fill="#8a5a3b"/><rect x="${x}" y="${y}" width="120" height="90" rx="10" fill="#a8ef84" stroke="#6cc24a" stroke-width="4"/>`);
    for (let i = 0; i < 70; i++) {
      const x = rr(0, 1400), y = rr(0, 1400), k = rr(.7, 1.3);
      if (Math.hypot(x - C, y - C) < 150 || near(x, y)) continue;
      g += `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="8" cy="10" rx="30" ry="22" fill="#0002"/>
        <circle cx="-10" cy="0" r="18" fill="#2e9e44"/><circle cx="10" cy="-4" r="20" fill="#2e9e44"/><circle cx="0" cy="-16" r="18" fill="#3bb453"/>
        <circle cx="-4" cy="-20" r="7" fill="#6fd97d"/></g>`;
    }
    for (let i = 0; i < 120; i++) g += `<circle cx="${rr(0, 1400)}" cy="${rr(0, 1400)}" r="${rr(3, 5)}" fill="${['#fff', '#ffd93d', '#ff9ec7'][i % 3]}"/>`;
    $('deco').innerHTML = g;
  }
  drawDeco();

  // ---- 地面の点 → 画面上の位置を測って、立っている物（家・ピン・ラベル）を重ね層に置く ----
  function screenOf([x, y]) {
    const a = document.createElement('div');
    a.className = 'anchor'; a.style.left = x + 'px'; a.style.top = y + 'px';
    $('plane').appendChild(a);
    const r = a.getBoundingClientRect();
    a.remove();
    return r;
  }
  function stand(pt, html) {
    const r = screenOf(pt), w = $('hud').getBoundingClientRect();
    const sc = Math.max(.75, Math.min(1.25, r.width / 40)) * ($('wrap').clientWidth < 560 ? .8 : 1);
    const el = document.createElement('div');
    el.className = 'hp'; el.dataset.sc = sc;
    el.style.cssText = `left:${r.left + r.width / 2 - w.left}px;top:${r.top + r.height / 2 - w.top}px;transform:scale(${sc})`;
    el.innerHTML = html;
    $('hud').appendChild(el);
    return el;
  }
  // ラベル同士・ピンとの重なりを、ずれの小さい方向（上下か左右）に押し出して解消
  function relax() {
    const items = [...$('hud').querySelectorAll('.nudge, .solid')].map(e => {
      const r = e.getBoundingClientRect(), sc = +e.closest('.hp').dataset.sc, dx0 = (+e.dataset.dx || 0) * sc, dy0 = (+e.dataset.dy || 0) * sc;
      return { e, sc, solid:e.classList.contains('solid'), x:r.left - dx0 - 3, y:r.top - dy0 - 3, w:r.width + 6, h:r.height + 6, dx:dx0, dy:dy0 };
    });
    for (let it = 0; it < 40; it++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.solid && b.solid) continue;
        const ox = Math.min(a.x + a.dx + a.w, b.x + b.dx + b.w) - Math.max(a.x + a.dx, b.x + b.dx);
        const oy = Math.min(a.y + a.dy + a.h, b.y + b.dy + b.h) - Math.max(a.y + a.dy, b.y + b.dy);
        if (ox <= 0 || oy <= 0) continue;
        const k = ox < oy ? 'dx' : 'dy', o = Math.min(ox, oy);
        const dir = k === 'dx' ? ((b.x + b.dx + b.w / 2) >= (a.x + a.dx + a.w / 2) ? 1 : -1) : ((b.y + b.dy + b.h / 2) >= (a.y + a.dy + a.h / 2) ? 1 : -1);
        if (a.solid) b[k] += dir * o; else if (b.solid) a[k] -= dir * o; else { a[k] -= dir * o / 2; b[k] += dir * o / 2; }
        moved = true;
      }
      if (!moved) break;
    }
    const hb = $('hud').getBoundingClientRect();   // 地図の外にはみ出すラベルは内側へ戻す
    items.forEach(o => { if (!o.solid) o.dx += Math.max(0, hb.left + 4 - (o.x + o.dx)) - Math.max(0, o.x + o.dx + o.w - (hb.right - 4)); });
    items.filter(o => !o.solid).forEach(o => { o.e.dataset.dx = o.dx / o.sc; o.e.dataset.dy = o.dy / o.sc; o.e.style.translate = `${o.dx / o.sc}px ${o.dy / o.sc}px`; });
  }

  // 自宅を中心に、方角はそのまま。距離は「いちばん近い駅＝内側の輪、いちばん遠い駅＝外側の輪」の間に、
  // 実際の距離に応じて割り振る（ゆるく圧縮するので正確な比例ではないが、差ははっきり出る）
  function layout(home, all) {
    const kx = 111.32 * Math.cos(home.lat * Math.PI / 180), ky = 110.57;
    const sm = $('wrap').clientWidth < 560, max = Math.max(...all.map(s => s.km), .1), R0 = sm ? 60 : 110, mg = sm ? 70 : 90;
    const cw = sm ? 215 : 330, ch = sm ? 200 : 290;   // 右上の結果カードの範囲（ここには駅を置かない）
    let R1 = 460;
    for (let n = 0; n < 16; n++, R1 = Math.max(R0 + 60, R1 * .9)) {
      all.forEach(s => {
        const dx = (s.lng - home.lng) * kx, dy = (s.lat - home.lat) * ky, r = Math.hypot(dx, dy) || 1e-6;
        const R = R0 + (R1 - R0) * Math.pow(s.km / max, .75);
        s.p = [C + dx / r * R, C - dy / r * R];
      });
      if (all.every(s => { const r = screenOf(s.p), w = $('wrap').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        return cx > w.left + mg && cx < w.right - mg && cy > w.top + 110 && cy < w.bottom - 40
          && !(cx > w.right - cw && cy < w.top + ch); })) break;
    }
    for (let it = 0; it < 20; it++) {   // 同じ方角で重なるピンは、遠い方を少し回してずらす
      let moved = false;
      all.forEach(a => all.forEach(b => {
        if (a === b || b.km < a.km || (b.rot || 0) >= .6 || Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > 90) return;
        const ang = Math.atan2(b.p[1] - C, b.p[0] - C) + .2, R = Math.hypot(b.p[0] - C, b.p[1] - C);
        b.p = [C + Math.cos(ang) * R, C + Math.sin(ang) * R];
        b.rot = (b.rot || 0) + .2;   // 方角が大きく狂わないよう、ずらすのは合計0.6rad（約35°）まで
        moved = true;
      }));
      if (!moved) break;
    }
  }

  // ---- バス停：Photon（OpenStreetMapの検索サービス）をブラウザから直接検索 ----
  async function busStopsWeb(lat, lng, r, name) {
    const url = CONFIG.PHOTON + (name ? 'api/?q=' + encodeURIComponent(name) + '&limit=15' : 'reverse?radius=' + r + '&limit=50')
      + '&lat=' + lat + '&lon=' + lng + '&osm_tag=highway:bus_stop&lang=default';
    const res = await fetch(url).catch(() => null);
    if (!res || !res.ok) throw new Error('バス停データを取得できませんでした。少し待ってね');
    return (await res.json()).features.filter(f => f.properties && f.properties.name && f.properties.osm_value === 'bus_stop')
      .map(f => ({ lat:f.geometry.coordinates[1], lon:f.geometry.coordinates[0], tags:{ name:f.properties.name } }));
  }
  const kmBetween = (a, b) => { const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(s)); };
  function groupBus(home, els) {   // 同じ名前のバス停（道路の両側など）は1つにまとめる
    const by = {};
    els.forEach(e => {
      const t = e.tags || {};
      if (!t.name || e.lat == null) return;
      const st = { name:t.name, lat:e.lat, lng:e.lon, km:kmBetween(home, { lat:e.lat, lng:e.lon }), lines:[t.operator || t.network || 'バス'] }, cur = by[st.name];
      if (!cur) by[st.name] = st;
      else { if (!cur.lines.includes(st.lines[0])) cur.lines.push(st.lines[0]); if (st.km < cur.km) Object.assign(cur, { lat:st.lat, lng:st.lng, km:st.km }); }
    });
    return Object.values(by).sort((a, b) => a.km - b.km);
  }
  async function busAround(home) {   // 5つ見つかるまで範囲を広げる（1km → 2km → 3km）
    let list = [];
    for (const r of CONFIG.BUS_RADII_KM) {
      list = groupBus(home, await busStopsWeb(home.lat, home.lng, r, ''));
      if (list.length >= 5) break;
    }
    if (!list.length) throw new Error('近くにバス停が見つからないみたい');
    return list.slice(0, 20);
  }
  // 徒歩：近い8件だけ徒歩ルートを調べて並べ直す（残りは直線×1.25で推定）
  const est = x => ({ ...x, line:x.km, km:x.km * CONFIG.EST_FACTOR, min:Math.max(1, Math.round(x.km * CONFIG.EST_FACTOR * 1000 / CONFIG.WALK_M_PER_MIN)), est:true });
  async function walkTop(home, list) {
    const top = await call('walkList', home, list.slice(0, CONFIG.WALK_TOP));
    return { home, list:top.sort((a, b) => a.km - b.km).concat(list.slice(CONFIG.WALK_TOP).map(est)) };
  }
  async function busByName(name, home) {
    const list = groupBus(home, await busStopsWeb(home.lat, home.lng, 0, norm(name)));
    return list.find(x => norm(x.name) === norm(name)) || list[0] || null;
  }

  // ---- 先読み：住所を入れた時点で駅を検索しておく ----
  let pre = { addr:'', p:null };
  function prefetch() {
    const a = $('addr').value.trim(), m = mode, k = m + '|' + a;
    if (!a || pre.addr === k) return pre.p;
    const chip = $('chip');
    chip.className = 'chip on'; chip.textContent = '🔍 まわりの' + WORD() + 'を下見中…';
    const p = call('nearby', a, m).then(async d => m === 'bus' ? walkTop(d.home, await busAround(d.home)) : d);
    pre = { addr:k, p, data:null };
    p.then(d => { if (pre.p === p) { pre.data = d; chip.className = 'chip on ok'; chip.textContent = '✅ 準備OK！'; } },
           e => { if (pre.p === p) { chip.className = 'chip on ng'; chip.textContent = '⚠️ ' + (e.message || '見つからないかも'); pre = { addr:'', p:null }; } });
    return p;
  }
  let tmr;
  $('addr').addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(prefetch, 700); });
  $('addr').addEventListener('change', prefetch);
  $('addr').addEventListener('keydown', e => e.key === 'Enter' && !e.isComposing && run());
  $('to').addEventListener('keydown', e => e.key === 'Enter' && !e.isComposing && run());

  // ---- 入力中の候補（近くの駅／バス停から、近い順に最大6件） ----
  let sugIdx = -1;
  function hideSug() { $('sug').hidden = true; sugIdx = -1; }
  function showSug() {
    const box = $('sug'), q = norm($('st').value), a = $('addr').value.trim();
    box.hidden = false; sugIdx = -1;
    if (!a) { box.innerHTML = '<div class="msg">先に住所を入れてね</div>'; return; }
    if (!(pre.data && pre.addr === mode + '|' + a)) {
      box.innerHTML = '<div class="msg">🔍 まわりを下見中…</div>';
      const p = prefetch();
      if (p) p.then(() => document.activeElement === $('st') && showSug(), () => hideSug());
      return;
    }
    const items = pre.data.list.filter(x => !q || norm(x.name).includes(q)).slice(0, 6);
    if (!items.length || (items.length === 1 && norm(items[0].name) === q)) { hideSug(); return; }
    box.innerHTML = items.map(x => `<div class="it" data-v="${esc(x.name)}"><span>${esc(x.name + SFX())}</span><small>${walkTxt(x)}</small></div>`).join('');
  }
  $('sug').addEventListener('mousedown', e => { const it = e.target.closest('.it'); if (it) { e.preventDefault(); $('st').value = it.dataset.v; hideSug(); } });
  $('st').addEventListener('input', showSug);
  $('st').addEventListener('focus', showSug);
  $('st').addEventListener('blur', () => setTimeout(hideSug, 100));
  $('st').addEventListener('keydown', e => {
    const its = [...$('sug').querySelectorAll('.it')];
    if (!$('sug').hidden && its.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      sugIdx = (sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length;
      its.forEach((el, i) => el.classList.toggle('on', i === sugIdx));
      return;
    }
    if (e.key === 'Escape') { hideSug(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    if (!$('sug').hidden && sugIdx >= 0) { $('st').value = its[sugIdx].dataset.v; hideSug(); return; }
    hideSug(); run();
  });
  function setMode(m) {
    if ($('btn').disabled || mode === m) return;
    const b = $(m === 'bus' ? 'mBus' : 'mTrain').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const apply = () => {
      mode = m;
      document.body.classList.toggle('bus', m === 'bus');
      $('mTrain').classList.toggle('on', m === 'train'); $('mBus').classList.toggle('on', m === 'bus');
      $('stLabel').textContent = m === 'bus' ? '🚌 わたしの最寄バス停' : '🚃 わたしの最寄駅';
      $('st').placeholder = m === 'bus' ? '丸の内一丁目' : '大手町'; $('st').value = ''; hideSug();
      say(m === 'bus' ? 'バス停モードだよ！' : '駅モードだよ！');
    };
    if (!reduce) {   // 押したボタンから色の円を広げる（画面を止めない軽い方法）
      const d = 2 * Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), wp = document.createElement('div');
      wp.className = 'wipe';
      wp.style.cssText = `left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px;background:${m === 'bus' ? '#ffb54d' : '#9be77a'}`;
      document.body.appendChild(wp);
      setTimeout(() => wp.remove(), 700);
    }
    apply();
    prefetch();
  }
  $('wrap').addEventListener('click', () => { if ($('btn').disabled) fast = true; });
  async function copyResult() {
    try { await navigator.clipboard.writeText(lastText); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = lastText; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('📋 コピーしました！');
  }

  stand([C, C], `${HOUSE}<div class="hc">${chara(3)}</div>`);
    const busStop = () => stand(BUS_PT, `<div class="solid" style="position:absolute;left:-20px;top:-90px;width:40px;height:90px"></div><div style="position:absolute;left:-20px;top:-90px">${BUS_STOP}</div>`);
  busStop();

  async function run() {
    const a = $('addr').value.trim(), s = $('st').value.trim();
    if (!a || !s) return say('住所と' + WORD() + '、どっちも入れてね！');
    hideSug(); $('btn').disabled = true; $('btn').textContent = 'しらべ中…';
    fast = reduce; speed = lastKey === mode + '|' + a ? .5 : 1; lastKey = mode + '|' + a;
    $('hero').classList.add('busy'); say('しらべてくるね！');
    $('fx').innerHTML = ''; $('hud').innerHTML = ''; $('list').innerHTML = ''; $('result').className = 'card result';
    const app = document.querySelector('.app'), opening = !app.classList.contains('open'), pf = prefetch();
    app.classList.add('open');   // 右の列がにゅっと出る。地図の幅が決まってから家とピンを置く
    if (opening && !reduce) await sleep(520);
    stand([C, C], `<div class="solid" style="position:absolute;left:-38px;top:-70px;width:76px;height:70px"></div>${HOUSE}<div class="hc">${chara(3)}</div>`);
    busStop();
    const land = matchMedia('(orientation:landscape) and (max-height:520px)').matches;   // スマホ横向きは結果カードが上部の帯になる
    $('radar').hidden = false;                       // 待っている間はレーダーが回る
    if (matchMedia('(max-width:760px)').matches) $('wrap').scrollIntoView({ behavior:'smooth', block:'start' });   // スマホは地図までスクロール
    try {
      const d = await pf;
      let all = d.list.slice(0, 5).map(x => ({ ...x }));
      const key = norm(s);
      let target = all.find(x => norm(x.name) === key);
      if (!target) {
        const inPool = d.list.find(x => norm(x.name) === key);
        say(s + 'をさがしてるよ…');
        target = inPool ? { ...inPool } : mode === 'bus' ? await busByName(s, d.home) : await call('station', s, d.home.lat, d.home.lng);
        if (target && (target.est || target.min == null)) target = (await call('walkList', d.home, [{ ...target, km:target.line != null ? target.line : target.km }]))[0];
        if (target) { target.outside = true; all.push(target); }
      }
      const to = mode === 'train' ? norm($('to').value) : '';
      if (to) {   // 到着駅が入っていれば、各駅からの所要時間（目安）も出す
        say(to + '駅までのルートを計算中…');
        await Promise.all([...all, target].filter(Boolean).map(async x => { x.route = await call('route', x, to).catch(() => null); }));
      }
      $('radar').hidden = true;
      await render(d.home, all, target, a, s, to);
    } catch (e) { $('radar').hidden = true; say('あれれ… ' + (e.message || e)); }
    done();
  }
  function done() { $('btn').disabled = false; $('btn').textContent = 'ジャッジ！'; $('hero').classList.remove('busy'); }

  // にょ〜んと伸びる矢印（少し行き過ぎて戻る）
  const nyoon = k => k >= 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(10 * k);
  function arrow(to, color, hit, ms) {
    return new Promise(res => {
      const w = hit ? 12 : 8, sz = hit ? 22 : 16, ns = 'http://www.w3.org/2000/svg';
      const g = document.createElementNS(ns, 'g');
      g.innerHTML = `<line stroke="${INK}" stroke-width="${w + 7}" stroke-linecap="round"/><line stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>
        <line stroke="#fff" stroke-opacity=".6" stroke-width="${w / 3}" stroke-linecap="round" stroke-dasharray="2 14"/>
        <path d="M${-sz} ${-sz * .85} L${sz} 0 L${-sz} ${sz * .85} Z" fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
      $('fx').appendChild(g);
      const [l1, l2, l3, head] = g.children, deg = Math.atan2(to[1] - C, to[0] - C) * 180 / Math.PI, t0 = performance.now();
      [l1, l2, l3].forEach(l => { l.setAttribute('x1', C); l.setAttribute('y1', C); });
      (function step(t) {
        const k = fast || ms <= 0 ? 1 : Math.min((t - t0) / ms, 1), e = nyoon(k), x = C + (to[0] - C) * e, y = C + (to[1] - C) * e;
        [l1, l2, l3].forEach(l => { l.setAttribute('x2', x); l.setAttribute('y2', y); });
        head.setAttribute('transform', `translate(${x} ${y}) rotate(${deg})`);
        k < 1 ? requestAnimationFrame(step) : (head.remove(), res());
      })(t0);
    });
  }

  function confetti() {
    for (let i = 0; i < 60; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = [PINK, ...COLORS][i % 6];
      c.style.borderRadius = i % 3 ? '2px' : '50%';
      c.style.animationDuration = 1.6 + Math.random() * 1.6 + 's';
      c.style.animationDelay = Math.random() * .6 + 's';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 4000);
    }
  }

  async function render(home, all, target, addr, claimed, to) {
    const best = all.filter(x => !x.outside)[0].km, isHit = x => target && x.name === target.name;
    layout(home, all);
    say(WORD() + 'をさがすよ〜！');
    $('skip').hidden = fast;

    // 遠い駅から順に伸ばし、主張された駅は最後に
    const order = all.map((x, i) => ({ x, i })).sort((a, b) => (isHit(a.x) - isHit(b.x)) || (b.x.km - a.x.km));
    for (const { x, i } of order) {
      const hit = isHit(x), col = hit ? PINK : x.outside ? COLORS[5] : COLORS[i % 5], h = hit ? 64 : 46;
      if (hit) { say(x.name + SFX() + 'は…？'); await sleep(T(350)); }
      await arrow(x.p, col, hit, T(hit ? 800 : 420));
      const left = x.p[0] < C, hs = hit ? 46 : 32;
      stand(x.p, `<div class="${hit ? 'hit' : ''}" style="--c:${col}"><div class="dot"></div><i class="stem" style="height:${h}px"></i>
        <div class="solid" style="position:absolute;left:${-hs / 2}px;top:${-h - hs}px;width:${hs}px;height:${hs}px"></div><b class="head" style="top:${-h - hs}px">${hit ? '★' : x.outside ? '?' : i + 1}</b>
        <div class="tag nudge" style="top:${-h - hs / 2 - 13}px;${left ? 'right' : 'left'}:${hs / 2 + 6}px">${esc(x.name + SFX())}</div></div>`);
      stand([C + (x.p[0] - C) * .6, C + (x.p[1] - C) * .6], `<div class="dist nudge ${hit ? 'hit' : ''}">${walkTxt(x)}</div>`);
      relax();
      await sleep(T(90));
    }
    $('skip').hidden = true;

    // 候補の比較：横棒グラフ（徒歩＋電車）。速い順に並べ、差を右端に出す
    const tot = x => to ? (x.route ? x.min + x.route.min : null) : x.min, b0 = all[0];
    const rows = all.map((x, i) => ({ x, i, t:tot(x) })).sort((p, q) => (p.t ?? 1e9) - (q.t ?? 1e9));
    const fastT = rows[0].t, maxT = Math.max(...rows.map(r => r.t || 0)) || 1;
    $('list').innerHTML = `<div class="cmphd"><h2>候補の比較</h2><span class="lg"><i class="w"></i>徒歩${to ? '<i class="r"></i>電車（目安）' : ''}</span></div>` +
      rows.map(({ x, i, t }, k) => {
        const hit = isHit(x), d = t == null ? null : t - fastT;
        return `<div class="bar ${hit ? 'hit' : ''}" style="--d:${k * .07}s">
          <span class="no" style="background:${x.outside ? COLORS[5] : COLORS[i % 5]}">${hit ? '★' : x.outside ? '?' : i + 1}</span>
          <div class="bm"><div class="bl"><b>${esc(x.name + SFX())}</b><small>${to && x.route ? (x.route.xfer ? esc(x.route.at) + '乗換' : '乗換なし') + '・' : ''}${fmt(x.km)}</small></div>
            <div class="track">${t == null ? '<small class="na">ルート不明</small>' : `<i class="w" style="width:${x.min / maxT * 100}%"><em>${x.min}</em></i>${to ? `<i class="r" style="width:${x.route.min / maxT * 100}%"><em>${x.route.min}</em></i>` : ''}`}</div></div>
          <div class="bv">${t == null ? '—' : `<b>${t}<small>分</small></b><span class="${d <= (to ? CONFIG.ROUTE_TH.best : 0) ? 'ok' : 'ng'}">${d <= (to ? CONFIG.ROUTE_TH.best : 0) ? (k === 0 ? (to ? '👑 最速' : '👑 最寄り') : 'ほぼ最速') : '+' + d + '分'}</span>`}</div></div>`;
      }).join('');

    let lv, title, sub, route = '', why = '';
    const W = '最寄' + WORD(), th = TH[mode];
    if (!target) { lv = 3; title = 'その' + WORD() + 'が見つかりません'; sub = WORD() + '名を確認してね'; }
    else {
      const diff = target.km - best, b0 = all[0];
      const dmin = target.min - b0.min;
      sub = diff <= 0.005 ? '候補の中で最短です（' + walkTxt(target) + '）' : `最短の${b0.name + SFX()}より ${fmt(diff)}${dmin > 0 ? `（徒歩+${dmin}分）` : ''} 遠い`;
      [lv, title] = diff <= 0.005 ? [0, '正真正銘の' + W] : diff <= th.near ? [1, 'ほぼ' + W + '（誤差の範囲）'] : diff <= th.ok ? [2, 'まぁ許せる'] : [3, W + 'とは言えない'];
      if (to && target.route) {   // 到着駅までの合計（徒歩＋電車）で、より速いなら「合理的」に引き上げる
        const tot = x => x.min + x.route.min, quick = [...all, target].filter(x => x.route).sort((p, q) => tot(p) - tot(q))[0], dT = tot(target) - tot(quick), rt = CONFIG.ROUTE_TH;
        const lr = dT <= rt.best ? 0 : dT <= rt.near ? 1 : dT <= rt.ok ? 2 : 3;
        route = dT <= rt.best ? `${to}駅まで合計約${tot(target)}分で最速` : `${to}駅まで合計約${tot(target)}分（最速の${quick.name}駅より+${dT}分）`;
        if (lr < lv) [lv, title, why] = [lr, lr === 0 ? '最寄りではないけど合理的！' : 'ルートを考えるとアリ', 'ルートで考えると合理的！'];
      } else if (to) route = `${to}駅までのルートは計算できませんでした（乗換2回以上かも）`;
    }
    const RANK = [['PERFECT!', 3, `やったね！ほんものの${W}！`], ['GREAT!', 2, `ほぼ${W}！セーフ！`],
                  ['GOOD', 1, 'うーん、まぁ許す！'], ['MISS…', 0, `それは${W}じゃないかも…`]][lv];
    const stars = [0, 1, 2].map(n => `<i>${n < RANK[1] ? '⭐' : '☆'}</i>`).join('');
    lastText = `【最寄${WORD()}ジャッジ】${addr}\n主張：` + (target ? `${target.name + SFX()}（${walkTxt(target)}・${fmt(target.km)}）→ ${title}` : `${claimed} → ${title}`)
      + `\n最短：${b0.name + SFX()}（${walkTxt(b0)}・${fmt(b0.km)}）` + (route ? `\n到着駅：${route}（所要時間は目安）` : '');
    const ICON = ['🏆', '👍', '🙆', '🤔'][lv], rankOf = target ? rows.findIndex(r => isHit(r.x)) + 1 : 0;
    const kpi = (lab, n, u, sub, good) => `<div class="kpi ${good ? 'good' : ''}"><span>${lab}</span><b><em data-n="${n}">${n}</em><small>${u}</small></b><small>${sub}</small></div>`;
    $('result').innerHTML = `<div class="hero2"><div class="ic">${ICON}</div><div><div class="head2"><span class="rank">${RANK[0]}</span><span class="stars">${stars}</span></div>
        <div class="ttl">${esc(title)}</div></div></div>
      <div class="sub">${esc(sub)}</div>
      ${target ? `<div class="kpis">
        ${kpi('徒歩', target.min, '分', target.min <= b0.min ? '最短' : '最短より+' + (target.min - b0.min) + '分', target.min <= b0.min)}
        ${kpi('距離', target.km < 1 ? Math.round(target.km * 1000) : +target.km.toFixed(2), target.km < 1 ? 'm' : 'km', target.km - best <= 0.005 ? '最短' : '+' + fmt(target.km - best), target.km - best <= 0.005)}
        ${to && target.route ? kpi(esc(to) + '駅まで', tot(target), '分', tot(target) - fastT <= CONFIG.ROUTE_TH.best ? '最速（目安）' : '最速より+' + (tot(target) - fastT) + '分', tot(target) - fastT <= CONFIG.ROUTE_TH.best) : ''}
        ${kpi(to && target.route ? '速さの順位' : '近さの順位', rankOf, '位', all.length + 'つの中で', rankOf === 1)}
      </div>` : ''}
      ${route && !target.route ? `<div class="rt">🚃 ${esc(route)}</div>` : ''}
      <div class="acts"><button class="copy b-copy" onclick="copyResult()"><i>📋</i>コピー</button>${to && target ? `<a href="https://transit.yahoo.co.jp/search/result?from=${encodeURIComponent(target.name)}&to=${encodeURIComponent(to)}" target="_blank" rel="noopener" class="copy b-rt"><i>🚃</i>乗換案内<span class="ext">↗</span></a>` : ''}</div>`;
    countUp($('result'));
    $('result').className = 'card result show lv' + lv;
    say(why || RANK[2]);
    if (lv <= 1) confetti();
  }

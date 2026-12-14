// Web版（GitHub Pages）用のデータ取得。Apps Script の代わりに、ブラウザから直接無料のサービスを呼ぶ
// 住所 → 座標：国土地理院 ／ 駅：HeartRails Express ／ 徒歩ルート：OSRM（OpenStreetMap）
(() => {
  const API = {
    GSI: 'https://msearch.gsi.go.jp/address-search/AddressSearch?q=',
    STATION: 'https://express.heartrails.com/api/json?method=getStations&',
    OSRM_FOOT: 'https://routing.openstreetmap.de/routed-foot/table/v1/driving/',
  };
  const OFFSETS = [[0, 0], [.014, 0], [-.014, 0], [0, .017], [0, -.017]];   // 自宅と周囲4方向（約1.5km先）を同時に検索
  const POOL_SIZE = 20;

  const memo = new Map();   // 同じ問い合わせは使い回す（失敗したら忘れる）
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn().catch(e => { memo.delete(key); throw e; }));
    return memo.get(key);
  };
  const getJSON = async url => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('通信に失敗しました（' + r.status + '）');
    return r.json();
  };
  const km = (a, b) => {
    const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(s));
  };
  const toSt = (home, s) => ({ name: s.name, lat: +s.y, lng: +s.x, km: km(home, { lat: +s.y, lng: +s.x }), lines: [s.line] });
  const est = s => ({ ...s, line: s.km, km: s.km * CONFIG.EST_FACTOR, min: Math.max(1, Math.round(s.km * CONFIG.EST_FACTOR * 1000 / CONFIG.WALK_M_PER_MIN)), est: true });
  const stations = j => (j && j.response && j.response.station) || [];

  function geocode(address) {
    return once('gc|' + address, async () => {
      const j = await getJSON(API.GSI + encodeURIComponent(address));
      if (!j.length) throw new Error('住所を特定できませんでした');
      const [lng, lat] = j[0].geometry.coordinates;
      return { lat, lng };
    });
  }

  // 徒歩ルート：自宅から各地点までの距離と時間を1回の問い合わせでまとめて取る。取れないときは直線距離から推定
  async function walkList(home, arr) {
    if (!arr.length) return [];
    const coords = [home, ...arr].map(p => (+p.lng).toFixed(6) + ',' + (+p.lat).toFixed(6)).join(';');
    const d = await once('wk|' + coords, () => getJSON(API.OSRM_FOOT + coords + '?sources=0&annotations=distance,duration')).catch(() => null);
    return arr.map((s, i) => {
      const m = d && d.distances && d.distances[0][i + 1], sec = d && d.durations && d.durations[0][i + 1];
      return m != null && sec != null ? { ...s, line: s.km, km: m / 1000, min: Math.max(1, Math.round(sec / 60)), est: false } : est(s);
    });
  }

  async function nearby(address, mode) {
    const home = await geocode(address);
    if (mode === 'bus') return { home };
    return once('nb|' + address, async () => {
      const groups = await Promise.all(OFFSETS.map(([dy, dx]) =>
        getJSON(API.STATION + 'x=' + (home.lng + dx) + '&y=' + (home.lat + dy)).then(stations).catch(() => [])));
      const byName = {};
      groups.flat().forEach(s => {
        const st = toSt(home, s), cur = byName[st.name];
        if (!cur) byName[st.name] = st;
        else {
          if (!cur.lines.includes(s.line)) cur.lines.push(s.line);
          if (st.km < cur.km) Object.assign(cur, { lat: st.lat, lng: st.lng, km: st.km });
        }
      });
      const all = Object.values(byName).sort((a, b) => a.km - b.km).slice(0, POOL_SIZE);
      if (!all.length) throw new Error('周辺に駅が見つかりませんでした');
      const top = await walkList(home, all.slice(0, CONFIG.WALK_TOP));
      return { home, list: top.sort((a, b) => a.km - b.km).concat(all.slice(CONFIG.WALK_TOP).map(est)) };
    });
  }

  // 候補外の駅：駅名で検索して、自宅にいちばん近い同名駅
  async function station(name, lat, lng) {
    const home = { lat, lng }, key = String(name).normalize('NFKC').replace(/\s/g, '').replace(/駅$/, '');
    const hits = stations(await getJSON(API.STATION + 'name=' + encodeURIComponent(key))).map(s => toSt(home, s)).sort((a, b) => a.km - b.km);
    if (!hits.length) return null;
    const t = hits[0];
    t.lines = [...new Set(hits.filter(h => h.km - t.km < 0.5).map(h => h.lines[0]))];
    return t;
  }

  // ---- 到着駅までの所要時間（目安）：路線の駅の並びと位置から、乗車距離÷速さ＋停車時間＋乗換1回までで見積もる ----
  const lineSt = line => once('ln|' + line, async () => stations(await getJSON(API.STATION + 'line=' + encodeURIComponent(line))));
  const byName = name => once('nm|' + name, async () => stations(await getJSON(API.STATION + 'name=' + encodeURIComponent(name))));
  const pt = s => ({ lat: +s.y, lng: +s.x });
  function ride(list, a, b) {   // 同じ路線の2駅間の乗車時間（分）。環状線は短い向きを使う
    const i = list.findIndex(s => s.name === a), j = list.findIndex(s => s.name === b);
    if (i < 0 || j < 0) return null;
    const seg = (lo, hi) => { let d = 0; for (let k = lo; k < hi; k++) d += km(pt(list[k]), pt(list[k + 1])); return { d, n: hi - lo }; };
    let r = seg(Math.min(i, j), Math.max(i, j));
    if (list.length > 2 && list[0].prev === list[list.length - 1].name) {
      const all = seg(0, list.length - 1).d + km(pt(list[list.length - 1]), pt(list[0]));
      if (all - r.d < r.d) r = { d: all - r.d, n: list.length - r.n };
    }
    return r.d / CONFIG.TRAIN_KMH * 60 + r.n * CONFIG.STOP_MIN;
  }
  async function route(from, to) {
    if (from.name === to) return { min: 0, xfer: 0, via: [] };
    const [all, self] = await Promise.all([byName(to), byName(from.name)]), dest = all.filter(s => km(from, pt(s)) < 100);   // 同名の遠い駅（他県）は除く
    if (!dest.length) return null;
    const fL = [...new Set([...from.lines, ...self.filter(s => km(from, pt(s)) < 1).map(s => s.line)])], dL = [...new Set(dest.map(s => s.line))];
    const L = {};
    await Promise.all([...new Set([...fL, ...dL])].map(async l => { L[l] = await lineSt(l).catch(() => []); }));
    let best = null;
    const put = r => { if (!best || r.min < best.min) best = r; };
    for (const a of fL) for (const b of dL) {
      if (a === b) { const m = ride(L[a], from.name, to); if (m != null) put({ min: m, xfer: 0, via: [a] }); continue; }
      const names = new Set(L[b].map(s => s.name));
      for (const t of L[a]) {
        if (!names.has(t.name) || t.name === from.name) continue;
        const m1 = ride(L[a], from.name, t.name), m2 = ride(L[b], t.name, to);
        if (m1 != null && m2 != null) put({ min: m1 + m2 + CONFIG.XFER_MIN, xfer: 1, via: [a, b], at: t.name });
      }
    }
    return best && { ...best, min: Math.max(1, Math.round(best.min)) };
  }

  window.WEB_API = { nearby, station, walkList, route };
})();

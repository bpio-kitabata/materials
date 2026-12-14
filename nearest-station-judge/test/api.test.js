// js/api.js（データ取得）のテスト。通信は偽の応答に差し替えて、組み立てと計算の部分を確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const CONFIG = { WALK_TOP: 8, EST_FACTOR: 1.25, WALK_M_PER_MIN: 80 };
const HOME = { lat: 35.6812, lng: 139.766 };
const STATIONS = [
  { name: '東京', line: 'JR山手線', x: 139.7671, y: 35.6812 },
  { name: '東京', line: '丸ノ内線', x: 139.7665, y: 35.6815 },
  { name: '大手町', line: '千代田線', x: 139.766, y: 35.6848 },
  { name: '神田', line: 'JR山手線', x: 139.7709, y: 35.6917 },
];

// 偽の fetch：URL を見て、それぞれのサービスと同じ形の応答を返す
function load({ osrmOk = true } = {}) {
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    const json = body => ({ ok: true, status: 200, json: async () => body });
    if (url.startsWith('https://msearch.gsi.go.jp/')) return json([{ geometry: { coordinates: [HOME.lng, HOME.lat] } }]);
    if (url.includes('heartrails') && url.includes('name=')) return json({ response: { station: STATIONS.filter(s => url.includes(encodeURIComponent('神田')) && s.name === '神田') } });
    if (url.includes('heartrails')) return json({ response: { station: STATIONS } });
    if (url.includes('routing.openstreetmap.de')) {
      if (!osrmOk) return { ok: false, status: 503, json: async () => ({}) };
      const n = url.split('/').pop().split('?')[0].split(';').length;
      return json({ code: 'Ok', distances: [Array.from({ length: n }, (_, i) => i * 300)], durations: [Array.from({ length: n }, (_, i) => i * 240)] });
    }
    throw new Error('想定外の URL: ' + url);
  };
  const ctx = { fetch, CONFIG, window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/api.js'), 'utf8'), ctx);
  return { api: ctx.window.WEB_API, calls };
}

test('nearby: 同じ駅名は1つにまとめ、路線をまとめ、徒歩ルートの近い順に並べる', async () => {
  const { api } = load();
  const r = await api.nearby('東京都千代田区丸の内1-9-1', 'train');
  assert.deepEqual({ ...r.home }, HOME);
  assert.deepEqual([...r.list.map(s => s.name)], ['東京', '大手町', '神田']);
  assert.deepEqual([...r.list[0].lines], ['JR山手線', '丸ノ内線']);
  assert.equal(r.list[0].est, false);
  assert.equal(r.list[0].km, 0.3);   // 徒歩ルートの距離（偽の応答では 300m）
  assert.equal(r.list[0].min, 4);    // 240秒 → 4分
});

test('nearby: バス停モードは自宅の座標だけを返す（バス停は画面側で検索）', async () => {
  const { api } = load();
  const r = await api.nearby('東京都千代田区丸の内1-9-1', 'bus');
  assert.deepEqual([...Object.keys(r)], ['home']);
});

test('nearby: 同じ住所の2回目は問い合わせずに前の結果を使う', async () => {
  const { api, calls } = load();
  await api.nearby('東京都千代田区丸の内1-9-1', 'train');
  const n = calls.length;
  await api.nearby('東京都千代田区丸の内1-9-1', 'train');
  assert.equal(calls.length, n);
});

test('walkList: 徒歩ルートが取れないときは直線距離×1.25で推定し、est を立てる', async () => {
  const { api } = load({ osrmOk: false });
  const [r] = await api.walkList(HOME, [{ name: 'A', lat: 35.6848, lng: 139.766, km: 0.4 }]);
  assert.equal(r.est, true);
  assert.equal(r.line, 0.4);
  assert.ok(Math.abs(r.km - 0.5) < 1e-9);
  assert.equal(r.min, 6);   // 500m ÷ 80m/分
});

test('station: 候補外の駅を名前で探し、自宅からの直線距離を付けて返す', async () => {
  const { api } = load();
  const t = await api.station('神田駅', HOME.lat, HOME.lng);
  assert.equal(t.name, '神田');
  assert.ok(t.km > 1 && t.km < 1.4, `km=${t.km}`);
});

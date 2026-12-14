// サーバー側（gas/Code.js）の計算部分のテスト。GAS専用の機能は使わない関数だけを読み込んで確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../gas/Code.js'), 'utf8') + '\nthis.api = { dist_, norm_, est_, mergeStations_, CONFIG };', ctx);
const { dist_, norm_, est_, mergeStations_, CONFIG } = ctx.api;

test('dist_: 東京駅〜新宿駅の直線距離はおよそ6.1km', () => {
  const km = dist_(35.681236, 139.767125, 35.690921, 139.700258);
  assert.ok(km > 6.0 && km < 6.3, `km=${km}`);
});

test('dist_: 同じ地点は0km', () => {
  assert.equal(dist_(35, 139, 35, 139), 0);
});

test('norm_: 全角・空白・末尾の「駅」をそろえる', () => {
  assert.equal(norm_(' 大手町駅 '), '大手町');
  assert.equal(norm_('ＪＲ 東京駅'), 'JR東京');
  assert.equal(norm_('駅前'), '駅前');
});

test('est_: 徒歩ルートが取れないときは直線×係数で推定し、est を立てる', () => {
  const r = est_({ name: 'A', km: 0.8 });
  assert.equal(r.est, true);
  assert.equal(r.line, 0.8);
  assert.ok(Math.abs(r.km - 0.8 * CONFIG.EST_FACTOR) < 1e-9);
  assert.equal(r.min, Math.round(0.8 * CONFIG.EST_FACTOR * 1000 / CONFIG.WALK_M_PER_MIN));
});

test('mergeStations_: 同じ駅名は1つにまとめ、路線を足し、近い方の座標を使う', () => {
  const home = { lat: 35.68, lng: 139.76 };
  const groups = [
    [{ name: '東京', line: 'JR山手線', x: '139.767', y: '35.681' }],
    [{ name: '東京', line: '丸ノ内線', x: '139.765', y: '35.6805' }, { name: '大手町', line: '千代田線', x: '139.766', y: '35.685' }],
  ];
  const list = mergeStations_(home, groups);
  assert.equal(list.length, 2);
  const tokyo = list.find(s => s.name === '東京');
  assert.deepEqual([...tokyo.lines], ['JR山手線', '丸ノ内線']);
  assert.equal(tokyo.lng, 139.765);
});

// Web版（GitHub Pages 用の index.html）を、Apps Script 版の画面ファイルから組み立てる
//   node tools/build-web.js   （npm run build:web）
// 画面の見た目と処理は gas/ のものをそのまま使い、データ取得だけを web/api.js に差し替える
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// 置き換え。見つからなければ止める（元のファイルが変わって置き換え漏れが出るのを防ぐ）
const swap = (html, from, to) => {
  if (!html.includes(from)) throw new Error('置き換え元が見つかりません: ' + from.slice(0, 60));
  return html.split(from).join(to);   // replace() は "$" を特別扱いするので使わない
};

let html = read('gas/index.html');
html = swap(html, "<?!= include_('styles'); ?>", read('gas/styles.html'));
html = swap(html, "<?!= include_('script'); ?>",
  '<script>\n' + read('web/api.js') + '</script>\n' + read('gas/script.html') + '<script>\n' + read('web/extras.js') + '</script>\n');

// Apps Script の呼び出しを、ブラウザから直接呼ぶ版に差し替える
html = swap(html,
  'const call = (fn, ...a) => new Promise((ok, ng) => google.script.run.withSuccessHandler(ok).withFailureHandler(ng)[fn](...a));',
  'const call = (fn, ...a) => window.WEB_API[fn](...a);   // Web版：web/api.js でブラウザから直接取得');

// ページ情報（タブのアイコン、共有したときの表示、スマホの表示幅）
html = swap(html, '<base target="_top">\n<meta charset="utf-8">', `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>最寄駅ジャッジ｜その駅、ほんとに最寄り？</title>
<meta name="description" content="住所と最寄駅（バス停）を入れると、徒歩ルートで本当に最寄りかを判定します。">
<meta property="og:title" content="最寄駅ジャッジ">
<meta property="og:description" content="住所と最寄駅（バス停）を入れると、徒歩ルートで本当に最寄りかを判定します。">
<meta property="og:type" content="website">
<meta name="theme-color" content="#e3f9da">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🚉</text></svg>">`);

// データの出典（Web版は住所が国土地理院、徒歩ルートが OSRM）
html = swap(html, '／ルート：Google マップ</div>',
  '／住所：<a href="https://msearch.gsi.go.jp/" target="_blank" rel="noopener">国土地理院</a>／ルート：© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>（OSRM）</div>');

html = swap(html, '<!DOCTYPE html>\n', '<!DOCTYPE html>\n<!-- このファイルは tools/build-web.js で自動生成しています。直接編集せず、gas/ と web/ を直してから npm run build:web を実行してください -->\n');
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html を作成しました（' + Math.round(html.length / 1024) + 'KB）');

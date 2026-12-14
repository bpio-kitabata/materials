// Web版（GitHub Pages）だけの機能：URLで判定を共有、最近入力した住所の候補
(() => {
  const KEY = 'nearest-station-judge:history';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const save = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { } };

  // 最近の住所を入力候補（datalist）として出す
  const dl = document.createElement('datalist');
  dl.id = 'addrHistory';
  document.body.appendChild(dl);
  $('addr').setAttribute('list', 'addrHistory');
  const renderHistory = () => { dl.innerHTML = [...new Set(load().map(h => h.addr))].map(a => `<option value="${esc(a)}">`).join(''); };
  renderHistory();

  const shareUrl = () => {
    const q = new URLSearchParams({ addr: $('addr').value.trim(), st: $('st').value.trim() });
    if (mode === 'bus') q.set('mode', 'bus'); else if ($('to').value.trim()) q.set('to', $('to').value.trim());
    return location.origin + location.pathname + '?' + q;
  };

  // 結果が出たら、履歴に残して「共有リンク」ボタンを足す
  new MutationObserver(() => {
    const r = $('result');
    if (!r.classList.contains('show') || r.querySelector('.share')) return;
    const item = { mode, addr: $('addr').value.trim(), st: $('st').value.trim() };
    save([item, ...load().filter(h => h.addr !== item.addr || h.st !== item.st || h.mode !== item.mode)].slice(0, 8));
    renderHistory();
    const b = document.createElement('button');
    b.className = 'copy share b-share';
    b.innerHTML = '<i>🔗</i>共有リンク';
    b.onclick = async () => {
      const url = shareUrl();
      try { await navigator.clipboard.writeText(url); }
      catch (e) { const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
      history.replaceState(null, '', url);
      toast('🔗 共有リンクをコピーしました！');
    };
    r.querySelector('.copy').after(b);
  }).observe($('result'), { attributes: true, attributeFilter: ['class'] });

  // URLに住所と駅名が入っていたら、そのまま判定する（例：?addr=東京都千代田区丸の内1-9-1&st=大手町&mode=bus）
  const q = new URLSearchParams(location.search), bus = q.get('mode') === 'bus';
  if (bus) setMode('bus');
  setTimeout(() => {   // モード切り替えの演出（入力欄をリセットする）が終わってから値を入れる
    if (q.get('addr')) { $('addr').value = q.get('addr'); prefetch(); }
    if (q.get('st')) $('st').value = q.get('st');
    if (q.get('to')) $('to').value = q.get('to');
    if (q.get('addr') && q.get('st')) setTimeout(run, reduce ? 0 : 500);
  }, bus && !reduce ? 650 : 0);
})();

// 隠しコンテンツ：十字キーでキャラがおさんぽ。駅のピンに着くと「到着！」
(() => {
  const keys = new Set();
  let raf = 0, last = 0, wx = 0, wy = 0, met = '';
  document.addEventListener('keydown', e => {
    if (!e.key.startsWith('Arrow') || e.target.closest?.('input, textarea, select')) return;
    e.preventDefault(); keys.add(e.key);
    if (!raf) step(performance.now());   // 押した瞬間に1歩（短く押しただけでも動く）
  });
  document.addEventListener('keyup', e => keys.delete(e.key));
  addEventListener('blur', () => keys.clear());
  function step(t) {
    const c = $('hud').querySelector('.hc');
    if (!c || !keys.size) { raf = 0; last = 0; if (c) c.classList.remove('walking'); return; }
    if (!c.dataset.w) { c.dataset.w = 1; wx = wy = 0; met = ''; say('おさんぽ中♪'); }   // 再ジャッジで家が置き直されたら最初から
    const dt = last ? Math.min(50, t - last) : 50, v = .16 * dt; last = t;
    const dx = (keys.has('ArrowRight') - keys.has('ArrowLeft')) * v, dy = (keys.has('ArrowDown') - keys.has('ArrowUp')) * v;
    c.style.translate = `${wx + dx}px ${wy + dy}px`;
    const r = c.getBoundingClientRect(), h = $('hud').getBoundingClientRect();
    if (r.left < h.left || r.right > h.right || r.top < h.top || r.bottom > h.bottom) c.style.translate = `${wx}px ${wy}px`;   // 地図の外には出ない
    else { wx += dx; wy += dy; }
    const dir = dx ? 'side' : dy < 0 ? 'back' : dy > 0 ? 'front' : c.dataset.dir || 'front';   // 歩く向きに合わせて横向き・後ろ姿・正面
    if (dir !== (c.dataset.dir || 'front')) { c.dataset.dir = dir; c.innerHTML = chara(3, dir === 'side' ? PIX_SIDE : dir === 'back' ? PIX_BACK : PIX); }
    c.style.scale = dx < 0 || (!dx && c.style.scale === '-1 1' && dir === 'side') ? '-1 1' : '1 1';
    c.classList.add('walking');
    const fx = r.left + r.width / 2, fy = r.bottom;
    for (const d of $('hud').querySelectorAll('.dot')) {
      const b = d.getBoundingClientRect(), tag = d.parentElement.querySelector('.tag'), name = tag ? tag.textContent : '';
      if (name && name !== met && Math.hypot(fx - (b.left + b.width / 2), fy - (b.top + b.height / 2)) < 26) { met = name; say(name + 'に到着！'); toast('🚉 ' + name + 'に到着！'); }
    }
    raf = requestAnimationFrame(step);
  }
})();

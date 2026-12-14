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

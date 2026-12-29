/* global CONFIG, LocalSearch */
'use strict';

(() => {
  const dialog = document.querySelector('#site-search');
  if (!dialog) return;

  const input = dialog.querySelector('.search-input');
  const full = dialog.querySelector('.site-search__full');
  const retry = dialog.querySelector('.site-search__retry');
  const status = dialog.querySelector('.site-search__status');
  const results = dialog.querySelector('.site-search__results');
  const english = document.documentElement.lang === 'en';
  const previewPath = dialog.dataset.preview;
  // 全文分片按语言拆开：中文站加载 search.json，英文站加载 search-en.json，
  // 勾选「搜索正文」时才请求，且只下载当前语言的分片。
  const fullPath = dialog.dataset.full || CONFIG.path;
  const selectedPath = () => full.checked ? fullPath : previewPath;
  const indexes = new Map();
  const escapeText = document.createElement('span');
  let opener;

  function textForMarkup(text) {
    escapeText.textContent = text;
    return escapeText.innerHTML;
  }

  function findMatches(records, keywords) {
    const phrase = keywords.join(' ');
    const search = new LocalSearch({ top_n_per_article: CONFIG.localsearch.top_n_per_article, unescape: true });
    const matches = [];
    for (const record of records) {
      const { titleKey, contentKey } = record;
      // 所有词都要命中。正文之外的词只能精确匹配代码标识符，避免短词误中函数名。
      const codeTerms = keywords.filter(word => !titleKey.includes(word) && !contentKey.includes(word));
      if (!codeTerms.every(word => record.symbols?.has(word))) continue;

      // searchdb 默认匹配任意词，返回的 id 是结果序号。逐篇生成高亮片段，
      // 避免将筛选后的序号当成原始索引下标。
      let item = record;
      if (codeTerms.length) {
        const names = codeTerms.map(word => record.symbols.get(word));
        const label = english ? 'Code example · ' : '代码示例 · ';
        const url = new URL(record.url);
        url.hash = 'search-code-' + codeTerms[0];
        item = { ...record, url: url.href, content: textForMarkup(label + names.join(' · ')) };
      }
      search.datas = [item];
      const [result] = search.getResultItems(keywords);
      if (!result) continue;
      const titleHits = keywords.filter(word => titleKey.includes(word)).length;
      let rank = 0;
      if (codeTerms.length) rank = -1;
      else if (titleKey === phrase) rank = 4;
      else if (titleKey.includes(phrase)) rank = 3;
      else if (titleHits === keywords.length) rank = 2;
      else if (contentKey.includes(phrase)) rank = 1;
      matches.push({ ...result, rank, titleHits });
    }
    return matches.sort((a, b) => b.rank - a.rank || b.titleHits - a.titleHits || b.hitCount - a.hitCount);
  }

  function render() {
    const state = indexes.get(selectedPath());
    results.replaceChildren();
    retry.hidden = !state?.error;
    if (state?.error) {
      status.textContent = english ? 'Could not load the search index.' : '搜索索引加载失败，请重试。';
      return;
    }
    if (!state?.records) {
      status.textContent = english ? 'Loading search index…' : '正在加载搜索索引…';
      return;
    }

    const query = input.value.trim().toLowerCase();
    // 仅按空白分词，保留 Content-Type、HTTP/2、C++ 等技术名词中的标点。
    const keywords = [...new Set(query.split(/\s+/).filter(Boolean))];
    if (!keywords.length) {
      status.textContent = full.checked
        ? (english ? 'Search article text or enter a complete code identifier.' : '输入正文关键词或完整的代码标识符。')
        : (english ? 'Search titles, summaries, and topics.' : '输入技术名词、故障现象或文章标题。');
      return;
    }

    const matches = findMatches(state.records, keywords);
    if (!matches.length) {
      status.textContent = full.checked
        ? (english ? 'No results. Try another keyword.' : '没有匹配的文章，试试其他关键词。')
        : (english ? 'No results. Try searching article text and code.' : '没有匹配的文章，可以勾选「搜索正文和代码标识符」扩大范围。');
      return;
    }

    status.textContent = english
      ? (matches.length === 1 ? '1 result' : `${matches.length} results`)
      : `找到 ${matches.length} 篇文章`;
    const list = document.createElement('ul');
    list.className = 'search-result-list';
    list.innerHTML = matches.map(match => match.item).join('');
    results.append(list);
  }

  async function loadIndex() {
    const path = selectedPath();
    if (indexes.has(path)) {
      render();
      return;
    }
    const state = {};
    indexes.set(path, state);
    render();
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`Search index: ${response.status}`);
      const records = await response.json();
      // 缓存小写文本供匹配，交给 searchdb 生成 HTML 的字段仍须转义。
      state.records = records.flatMap(({ title, url, content, symbols }) => {
        const target = new URL(url, location.origin);
        if (!title || target.origin !== location.origin) return [];
        return [{
          title: textForMarkup(title), content: textForMarkup(content || ''), url: target.href,
          titleKey: title.toLowerCase(), contentKey: (content || '').toLowerCase(),
          symbols: symbols && new Map(symbols.map(word => [word.toLowerCase(), word]))
        }];
      });
    } catch (error) {
      state.error = error;
    }
    if (dialog.open && path === selectedPath()) render();
  }

  function open(trigger) {
    if (dialog.open) return;
    opener = trigger;
    dialog.showModal();
    input.focus();
    loadIndex();
  }

  document.querySelectorAll('[aria-controls="site-search"]').forEach(button => {
    button.addEventListener('click', () => open(button));
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    open(document.activeElement);
  });
  dialog.addEventListener('close', () => opener?.focus());
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    dialog.close();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { top, right, bottom, left } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  input.addEventListener('input', render);
  full.addEventListener('change', loadIndex);
  retry.addEventListener('click', () => {
    indexes.delete(selectedPath());
    input.focus();
    loadIndex();
  });

  // LocalSearch 的构造函数按 `constructor({ path = '' })` 解构，不传参会直接抛
  // TypeError，后面的高亮就不会执行。这里只需要高亮，不需要 path。
  const body = document.querySelector('.post-body');
  if (typeof LocalSearch === 'function') new LocalSearch({}).highlightSearchWords(body);
  // searchdb 高亮后，把片段锚点放在第一个命中的代码标识符上，方便直接阅读长文中的示例。
  if (body && location.hash.startsWith('#search-code-')) {
    const name = location.hash.slice('#search-code-'.length);
    // Hexo 可能把 core.log.debug 分到多个高亮标签。此时 searchdb 无法生成单个 mark，
    // 回退到代码行。升级高亮组件后可在 APISIX 插件文章里用该名称验证定位。
    const hit = [...body.querySelectorAll('pre mark.search-keyword')].find(mark => mark.textContent.toLowerCase() === name)
      || [...body.querySelectorAll('pre .line')].find(line => line.textContent.toLowerCase().includes(name));
    if (hit) hit.id = location.hash.slice(1);
  }
})();

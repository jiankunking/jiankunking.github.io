/* global CONFIG, LocalSearch */
'use strict';

(() => {
  const dialog = document.querySelector('#site-search');
  if (!dialog || typeof LocalSearch !== 'function') return;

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

  const aliases = new Map([['go', 'golang'], ['golang', 'go'], ['es', 'elasticsearch'], ['elasticsearch', 'es']]);
  const variants = word => aliases.has(word) ? [word, aliases.get(word)] : [word];
  // 缩写和数字不能命中更长的词。正文里的 http_status 可以按 HTTP 查找，
  // 代码定位和短别名仍按完整标识符检查，避免误中某个字段的一部分。
  function wordChars(word, identifier) {
    if (identifier || aliases.has(word)) return /\w/;
    if (/^[a-z]{4,}$/.test(word)) return /[a-z0-9]/i;
    return /^[a-z0-9]+$/.test(word) ? /\w/ : null;
  }

  // 用等长空格保留高亮偏移。裸链接不贡献协议名、路径和工单号。
  const blank = text => ' '.repeat(text.length);
  const maskLinks = text => text.replace(/https?:\/\/[!-~]+/gi, blank);

  // 仅明确搜索 HTTP 状态码时排除抓包序号、延时和带单位的数量。
  const statusIndex = words => words.includes('http') ? words.findIndex(word => /^[1-5]\d{2}$/.test(word)) : -1;
  const maskAmounts = text => text
    .replace(/\b(no\.?\s+|sleep\()[1-5]\d{2}\b/gi, '$1   ')
    .replace(/\b[1-5]\d{2}\b(?=\s*(?:[~～–-]\s*\d+\s*)?(?:毫秒|秒|字节|条|个|次|ms\b|bytes?\b|[kmgt]?b\b))/gi, blank);

  function searchKey(text) {
    // 技术词末尾也可能是数字。仅在状态码语境拆开纯数字，保留「第1次」「500毫秒」。
    return text.toLowerCase()
      .replace(/[a-z](?=\p{Script=Han})|\p{Script=Han}(?=[a-z])/gu, '$& ')
      .replace(/\b[a-z][\w./+-]*\d(?=\p{Script=Han})|\b[1-5]\d{2}(?=超时|错误|异常|报错|响应|状态码|故障)/gu, '$& ');
  }

  function termPattern(word, identifier = false) {
    if (aliases.has(word)) return '\\b(?:' + variants(word).join('|') + ')\\b';
    const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const chars = wordChars(word, identifier);
    return chars ? '(?<!' + chars.source + ')' + literal + '(?!' + chars.source + ')' : literal;
  }

  // searchdb 用 getIndexByWord 同时生成摘要和落地页高亮。过滤单词内部的命中，
  // 否则 RAG 相关文章里的 Storage 仍会被标色。升级后用搜索对话框测试核对。
  class BlogSearch extends LocalSearch {
    getIndexByWord(words, text) {
      const names = [...new Set(words.flatMap(variants))];
      const masked = maskLinks(text);
      const [hits] = super.getIndexByWord(names, statusIndex(words) < 0 ? masked : maskAmounts(masked));
      const valid = hits.filter(({ word, position }) => {
        const chars = wordChars(word, this.codeTerms?.includes(word));
        return !chars || (!chars.test(text.charAt(position - 1)) && !chars.test(text.charAt(position + word.length)));
      });
      return [valid, new Set(valid.map(hit => hit.word))];
    }
  }

  function findMatches(records, keywords) {
    const patterns = keywords.map(word => termPattern(word));
    const terms = patterns.map(pattern => new RegExp(pattern));
    const identifiers = keywords.map(word => new RegExp(termPattern(word, true)));
    const phrase = new RegExp(patterns.join(' '));
    const exact = keywords.join(' ');
    const statusCode = terms[statusIndex(keywords)];
    const search = new BlogSearch({ top_n_per_article: CONFIG.localsearch.top_n_per_article, unescape: true });
    const matches = [];
    for (const record of records) {
      const titleKey = statusCode ? maskAmounts(record.titleKey) : record.titleKey;
      const contentKey = statusCode ? maskAmounts(record.contentKey) : record.contentKey;
      // 所有词都要命中。正文之外的词只能精确匹配代码标识符，避免短词误中函数名。
      let titleHits = 0;
      let bodyTerm = -1;
      const codeTerms = [];
      for (const [i, word] of keywords.entries()) {
        // 正文里的 createOrUpdateShards 不能抢走代码示例中 updateShard 的定位。
        const term = record.symbols?.has(word) ? identifiers[i] : terms[i];
        if (term.test(titleKey)) titleHits++;
        else if (!term.test(contentKey)) codeTerms.push(word);
        else if (bodyTerm < 0) bodyTerm = i;
      }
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
      } else if (full.checked && bodyTerm >= 0) {
        // 跳到标题里没有的那个词。沿用 URL 锚点，让浏览器处理返回时的滚动恢复。
        const url = new URL(record.url);
        if (!url.hash) url.hash = 'search-hit-' + bodyTerm;
        item = { ...record, url: url.href };
      }
      search.datas = [item];
      search.codeTerms = codeTerms;
      const [result] = search.getResultItems(keywords);
      if (!result) continue;
      let rank = 0;
      if (codeTerms.length) rank = -1;
      else if (titleKey === exact) rank = 4;
      else if (phrase.test(titleKey)) rank = 3;
      else if (titleHits === keywords.length) rank = 2;
      else if (phrase.test(contentKey)) rank = 1;
      // 保留标题和完整短语的优先级，同档内先看词是否在同一句，再看词频。
      const together = rank === 0 && terms.length > 1 && contentKey.split(/[。！？；]|[.!?;]\s+/)
        .some(sentence => terms.every(term => term.test(sentence)));
      const codeInTitle = Boolean(statusCode && statusCode.test(titleKey));
      // 仅靠文末参考链接凑齐的散词排在正文匹配之后，仍保留完整标题和短语。
      const refs = rank === 0 && terms.length > 1
        ? contentKey.search(/(?:^|\s)(?:[一二三四五六七八九十\d]+[、.]\s*)?(?:参考资料|参考链接|相关文章|references)(?=\s|[:：])/)
        : -1;
      const fromRefs = refs >= 0 && terms.some(term => !term.test(titleKey) && !term.test(contentKey.slice(0, refs)));
      matches.push({ ...result, rank, titleHits, together, codeInTitle, fromRefs });
    }
    return matches.sort((a, b) => b.rank - a.rank || a.fromRefs - b.fromRefs || b.codeInTitle - a.codeInTitle || b.titleHits - a.titleHits
      || b.together - a.together || b.hitCount - a.hitCount);
  }

  function render() {
    const state = indexes.get(selectedPath());
    results.replaceChildren();
    results.scrollTop = 0;
    retry.hidden = !state?.error;
    if (state?.error) {
      status.textContent = english ? 'Could not load the search index.' : '搜索索引加载失败，请重试。';
      return;
    }
    if (!state?.records) {
      status.textContent = english ? 'Loading search index…' : '正在加载搜索索引…';
      return;
    }

    const query = searchKey(input.value.trim());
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
          titleKey: searchKey(maskLinks(title)), contentKey: searchKey(maskLinks(content || '')),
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

  const body = document.querySelector('.post-body');
  const name = location.hash.match(/^#search-code-([\w.-]+)$/)?.[1];
  const termIndex = location.hash.match(/^#search-hit-(\d+)$/)?.[1];
  const highlighter = new BlogSearch({});
  if (name) highlighter.codeTerms = [name];
  highlighter.highlightSearchWords(body);
  if (body && name) {
    // Hexo 可能将 core.log.debug 分到多个 span。先按完整代码行校验边界，
    // 再定位高亮标记，避免先命中 mappings、indicesOptions 等更长的名称。
    const exact = new RegExp(termPattern(name, true), 'i');
    const line = [...body.querySelectorAll('pre .line, pre > code')].find(el => exact.test(el.textContent))
      || [...body.querySelectorAll('pre')].find(el => exact.test(el.textContent));
    const hit = line && ([...line.querySelectorAll('mark.search-keyword')].find(mark => mark.textContent.toLowerCase() === name) || line);
    if (hit) hit.id = location.hash.slice(1);
  } else if (body && termIndex !== undefined) {
    const term = new URL(location.href).searchParams.get('highlight')?.split(' ')[termIndex];
    if (!term) return;
    const words = variants(term);
    const hit = [...body.querySelectorAll('mark.search-keyword')].find(mark =>
      words.includes(mark.textContent.toLowerCase()) && !mark.closest('pre, .post-provenance'));
    if (!hit) return;
    const details = hit.closest('details');
    if (details) details.open = true;
    hit.id = location.hash.slice(1);
  }
})();

/* global NexT */
'use strict';

(() => {
  const english = document.documentElement.lang === 'en';
  const navigation = document.querySelector('.site-nav-toggle .toggle');
  const sidebar = document.querySelector('.sidebar-toggle');
  const panel = document.querySelector('.sidebar');
  const back = document.querySelector('.back-to-top');

  // NexT 在父元素上切换菜单，侧栏也可由遮罩关闭。按实际状态同步按钮。
  const syncControls = () => {
    navigation?.setAttribute('aria-expanded', String(document.body.classList.contains('site-nav-on')));
    const open = document.body.classList.contains('sidebar-active');
    sidebar?.setAttribute('aria-expanded', String(open));
    // NexT 仅将关闭的侧栏平移到屏幕外。开关在侧栏外，保持可操作。
    const closed = !open;
    if (panel && panel.inert !== closed) {
      if (!open && panel.contains(document.activeElement)) sidebar?.focus({ preventScroll: true });
      panel.inert = closed;
      if (open && sidebar?.matches(':focus-visible')) {
        panel.querySelector('.sidebar-nav-active .sidebar-nav li[tabindex], a[href]')?.focus({ preventScroll: true });
      }
    }
    if (back) back.tabIndex = back.classList.contains('back-to-top-on') ? 0 : -1;
  };
  const observer = new MutationObserver(syncControls);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  if (back) observer.observe(back, { attributes: true, attributeFilter: ['class'] });
  if (sidebar) {
    sidebar.tabIndex = 0;
    sidebar.setAttribute('aria-label', english ? 'Toggle sidebar' : '切换侧栏');
  }
  syncControls();
  // NexT 在宽屏推开正文，在窄屏显示 .sidebar-dimmer 遮罩。
  // 只关闭遮挡正文的目录，沿用主题的滚动和历史记录。升级后检查两种宽度。
  const overlaysPage = () => {
    const dimmer = document.querySelector('.sidebar-dimmer');
    return dimmer && getComputedStyle(dimmer).display !== 'none';
  };
  const focusReadingTarget = target => {
    if (!target) return;
    if (!target.hasAttribute('tabindex') && target.tabIndex < 0) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };
  panel?.addEventListener('click', event => {
    const link = event.target.closest('.post-toc a[href^="#"]');
    if (!link || !overlaysPage()) return;
    window.dispatchEvent(new Event('sidebar:hide'));
    focusReadingTarget(document.getElementById(decodeURIComponent(link.hash.slice(1))));
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open], .fancybox__container')) return;
    if (event.key === 'Escape') {
      if (document.body.classList.contains('sidebar-active')) {
        window.dispatchEvent(new Event('sidebar:hide'));
        sidebar?.focus({ preventScroll: true });
      } else if (document.body.classList.contains('site-nav-on')) {
        navigation?.click();
        navigation?.focus();
      }
    }
    if (event.key !== 'Tab' || !panel || !document.body.classList.contains('sidebar-active') || !overlaysPage()) return;
    const items = [...new Set([...panel.querySelectorAll('a[href], button, [tabindex="0"]'), sidebar])]
      .filter(el => el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    event.preventDefault();
    items[index < 0 ? 0 : (index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
  });
  const tabs = document.querySelectorAll('.sidebar-nav li');
  for (const tab of tabs) {
    tab.setAttribute('role', 'button');
    tab.tabIndex = 0;
  }
  for (const control of [sidebar, back, ...tabs]) {
    control?.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      control.click();
    });
  }

  if (typeof NexT === 'undefined' || !NexT.utils) return;
  // NexT 在 DOMContentLoaded 中先执行 wrapTableWithBox。只让真正溢出的
  // 容器进入 Tab 顺序，窗口变化和代码折叠时也重新判断。
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      for (const { target } of entries) {
        if (target.scrollWidth > target.clientWidth) target.tabIndex = 0;
        else target.removeAttribute('tabindex');
      }
    });
    document.querySelectorAll('.post-body .table-container').forEach(box => observer.observe(box));
  });
  let status;
  let foldNumber = 0;

  // NexT 在调用 registerCopyButton 前已按配置为长代码生成 highlight-fold。
  // 它的 expand-btn 只支持一次展开。保留高度和遮罩，补充键盘操作、收起与跳过。
  function configureFold(block) {
    if (!block.classList.contains('highlight-fold')) return;
    block.querySelector('.expand-btn')?.remove();
    const hit = block.querySelector('[id^="search-code-"]');
    const lines = block.querySelectorAll('.code .line').length;
    // 500px 约能预览 26 行。剩余不足半屏的示例直接显示，避免只折叠几行。
    if (lines < 40) {
      block.classList.replace('highlight-fold', 'unfold');
      return;
    }
    const bar = document.createElement('div');
    bar.className = 'code-actions';
    const toggle = document.createElement('button');
    const skip = document.createElement('button');
    const collapse = document.createElement('button');
    if (!block.id) block.id = 'code-example-' + ++foldNumber;
    toggle.setAttribute('aria-controls', block.id);
    collapse.setAttribute('aria-controls', block.id);
    toggle.type = skip.type = collapse.type = 'button';
    collapse.className = 'code-collapse';
    collapse.textContent = english ? 'Collapse code' : '收起代码';
    skip.textContent = english ? 'Skip code' : '跳过代码';
    bar.append(toggle, skip);
    block.before(bar);
    block.after(collapse);
    const setOpen = open => {
      block.classList.toggle('highlight-fold', !open);
      block.classList.toggle('unfold', open);
      collapse.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? collapse.textContent : english ? `Show all ${lines} lines` : `展开全部 ${lines} 行`;
    };
    toggle.addEventListener('click', () => setOpen(block.classList.contains('highlight-fold')));
    collapse.addEventListener('click', () => {
      setOpen(false);
      toggle.focus();
      bar.scrollIntoView({ block: 'center' });
    });
    skip.addEventListener('click', () => {
      let cursor = collapse;
      while (cursor && !cursor.nextElementSibling) cursor = cursor.parentElement;
      const next = cursor?.nextElementSibling;
      if (!next) return;
      next.scrollIntoView({ block: 'start' });
      focusReadingTarget(next);
    });
    setOpen(Boolean(hit));
  }

  // NexT still locates the code and initializes each block. Supply a native
  // button so the same copy action works through touch and keyboard input.
  NexT.utils.registerCopyButton = (target, block, code) => {
    configureFold(block);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-btn';
    button.setAttribute('aria-label', english ? 'Copy code' : '复制代码');
    button.title = button.getAttribute('aria-label');
    const icon = document.createElement('i');
    icon.className = 'fa fa-copy fa-fw';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    target.append(button);

    if (!status) {
      status = document.createElement('span');
      status.className = 'site-copy-status';
      status.setAttribute('role', 'status');
      document.body.append(status);
    }
    let reset;
    button.addEventListener('click', async () => {
      const text = code || (block.querySelector('.code, code') || block).innerText;
      try {
        await navigator.clipboard.writeText(text);
        icon.className = 'fa fa-check-circle fa-fw';
        status.textContent = english ? 'Code copied.' : '已复制代码。';
      } catch {
        icon.className = 'fa fa-times-circle fa-fw';
        status.textContent = english ? 'Could not copy code.' : '复制失败，请手动选择代码。';
      }
      clearTimeout(reset);
      reset = setTimeout(() => { icon.className = 'fa fa-copy fa-fw'; }, 1200);
    });
  };
})();

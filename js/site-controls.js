/* global NexT */
'use strict';

(() => {
  const english = document.documentElement.lang === 'en';
  const navigation = document.querySelector('.site-nav-toggle .toggle');
  const sidebar = document.querySelector('.sidebar-toggle');
  const back = document.querySelector('.back-to-top');

  // NexT 在父元素上切换菜单，侧栏也可由遮罩关闭。按实际状态同步按钮。
  const syncControls = () => {
    navigation?.setAttribute('aria-expanded', String(document.body.classList.contains('site-nav-on')));
    sidebar?.setAttribute('aria-expanded', String(document.body.classList.contains('sidebar-active')));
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
  for (const control of [sidebar, back]) {
    control?.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      control.click();
    });
  }

  if (typeof NexT === 'undefined' || !NexT.utils) return;
  let status;

  // NexT still locates the code and initializes each block. Supply a native
  // button so the same copy action works through touch and keyboard input.
  NexT.utils.registerCopyButton = (target, block, code) => {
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

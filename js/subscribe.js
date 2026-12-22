/* 订阅弹窗：所有 [data-subscribe-trigger] 打开同一个 <dialog>。
   触发器保留 href="/atom.xml"，禁用 JS 时回退为直接打开订阅源。 */
(() => {
  const dialog = document.querySelector('#site-subscribe');
  if (!dialog) return;
  const english = document.documentElement.lang === 'en';
  const status = dialog.querySelector('.site-subscribe__status');
  const copy = dialog.querySelector('.site-subscribe__copy');
  let opener;

  function open(trigger) {
    if (dialog.open) return;
    opener = trigger;
    dialog.showModal();
    const first = dialog.querySelector('.site-subscribe__readers a');
    (first || dialog).focus();
  }

  document.querySelectorAll('[data-subscribe-trigger]').forEach(trigger => {
    trigger.addEventListener('click', event => {
      // 放行修饰键点击，保留"新标签页打开订阅源"的原生能力。
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(trigger);
    });
  });

  dialog.addEventListener('close', () => {
    status.textContent = '';
    opener?.focus();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { top, right, bottom, left } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });

  copy?.addEventListener('click', async () => {
    const url = copy.dataset.feed;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      // 剪贴板 API 在权限被拒或非安全上下文时不可用，退回旧接口。
      try {
        const probe = document.createElement('textarea');
        probe.value = url;
        probe.setAttribute('readonly', '');
        probe.style.position = 'fixed';
        probe.style.opacity = '0';
        document.body.append(probe);
        probe.select();
        ok = document.execCommand('copy');
        probe.remove();
      } catch {
        ok = false;
      }
    }
    status.textContent = ok
      ? (english ? 'Feed address copied.' : '已复制订阅地址。')
      : (english ? 'Copy failed — select the address manually.' : '复制失败，请手动选择地址。');
  });
})();

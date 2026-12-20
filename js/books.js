(function () {
  'use strict';

  // "如何系统思考"的配图支持在动图讲解与原图之间切换。
  // 两个面板同时保留在 DOM 里，切换只改 hidden，避免重新加载动图。
  document.querySelectorAll('[data-zoom-figure]').forEach(function (figure) {
    var buttons = figure.querySelectorAll('[data-zoom-view]');
    var panels = figure.querySelectorAll('[data-zoom-panel]');
    var originalPanel = figure.querySelector('[data-zoom-panel="original"]');

    // 原图默认 lazy + hidden，首次点击要等网络；指针移入按钮时提前预取，
    // 点击时直接命中缓存，消除约 0.8s 的空白。
    var preloadOriginal = function () {
      if (!originalPanel || originalPanel.preloaded) return;
      originalPanel.preloaded = true;
      var pre = new Image();
      pre.src = originalPanel.currentSrc || originalPanel.src;
    };
    var originalButton = figure.querySelector('[data-zoom-view="original"]');
    if (originalButton) {
      originalButton.addEventListener('mouseenter', preloadOriginal);
      originalButton.addEventListener('focus', preloadOriginal);
    }

    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        var view = button.getAttribute('data-zoom-view');
        buttons.forEach(function (item) {
          var active = item === button;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', String(active));
        });
        panels.forEach(function (panel) {
          panel.hidden = panel.getAttribute('data-zoom-panel') !== view;
        });
      });
    });
  });
}());

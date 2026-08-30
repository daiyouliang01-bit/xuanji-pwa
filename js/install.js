/* install.js — PWA「添加到主屏幕」引导
 * ------------------------------------------------------------------
 * - Chrome / Edge / Android：用 beforeinstallprompt 触发原生安装提示
 * - iOS Safari：不支持该事件，改为显示手动引导（分享 → 添加到主屏幕）
 * - 已安装（standalone）或 7 天内关闭过则不再打扰
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const KEY = 'xuanxue.install.dismissed';
  const WEEK = 7 * 24 * 3600 * 1000;

  const standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (standalone) return;   // 已经装到桌面了

  function dismissed() {
    try {
      const t = parseInt(localStorage.getItem(KEY) || '0', 10);
      return Date.now() - t < WEEK;
    } catch (e) { return false; }
  }
  function dismiss() {
    try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* 隐私模式 */ }
  }

  function banner(inner) {
    let box = document.getElementById('pwa-install');
    if (!box) {
      box = document.createElement('div');
      box.id = 'pwa-install';
      box.className = 'pwa-install';
      document.body.appendChild(box);
    }
    box.innerHTML = inner;
    // 触发入场动画
    requestAnimationFrame(() => box.classList.add('show'));
    const later = box.querySelector('[data-close]');
    if (later) later.onclick = () => { box.classList.remove('show'); dismiss(); };
    return box;
  }

  // ---- Android / Chrome：原生安装 ----
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();          // 阻止浏览器默认的迷你信息条
    deferred = e;
    if (dismissed()) return;
    const box = banner(
      '<div class="pwa-t">玄机 · 装到桌面</div>' +
      '<div class="pwa-d">添加到主屏幕后，可离线打开、秒速启动</div>' +
      '<div class="pwa-btns">' +
      '<button class="pwa-later" data-close>以后再说</button>' +
      '<button class="pwa-go">立即添加</button>' +
      '</div>'
    );
    box.querySelector('.pwa-go').onclick = async () => {
      box.classList.remove('show');
      try {
        deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice.outcome === 'accepted') dismiss();
      } catch (err) { /* 用户取消或浏览器不支持 */ }
      deferred = null;
    };
  });

  // ---- iOS Safari：只能手动引导 ----
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !window.navigator.standalone && !dismissed()) {
    setTimeout(() => {
      banner(
        '<div class="pwa-t">玄机 · 装到桌面</div>' +
        '<div class="pwa-d">点击底部「分享」<span class="pwa-ic">⬆️</span> → 选择「添加到主屏幕」，即可离线使用</div>' +
        '<div class="pwa-btns"><button class="pwa-later" data-close>知道了</button></div>'
      );
    }, 3500);
  }
})();

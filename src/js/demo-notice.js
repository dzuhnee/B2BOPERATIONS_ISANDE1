/* Every dashboard identifies local sample records clearly. */
(() => {
  const notice = document.createElement('div');
  notice.textContent = 'Demo data · Fictional sample records · Edits reset on reload';
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;padding:7px 11px;border-radius:8px;background:#24342b;color:white;font:12px/1.4 system-ui,sans-serif;box-shadow:0 2px 9px #0003;max-width:calc(100vw - 32px)';
  document.body.append(notice);
})();

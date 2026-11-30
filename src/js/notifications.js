(function () {
  'use strict';

  // No bundled per-role fixture notifications here anymore -- those were old
  // testing data. Every notification shown now comes from a real save/update
  // action on the page itself, pushed through window.B2BNotify() below, and
  // is persisted per signed-in user so it survives a reload of this device.
  const MAX_NOTIFICATIONS = 20;

  const escapeHtml = (value) => String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

  function getUser() {
    try {
      const user = JSON.parse(localStorage.getItem('loggedInUser') || 'null');
      if (user && user.role) return user;
    } catch (_) {
      // Fall back to the legacy session values below.
    }
    const role = localStorage.getItem('b2bUserRole') || document.getElementById('userRole')?.textContent.trim();
    return role ? { role, email: '', name: localStorage.getItem('b2bUserName') || '' } : null;
  }

  function relativeTime(iso) {
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return '';
    const minutes = Math.round((Date.now() - then) / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(then);
  }

  // Pages call window.B2BNotify() as soon as their own module script loads
  // (well before DOMContentLoaded's initialize() below runs), so pushes that
  // arrive early are queued here and flushed once the UI exists.
  let live = null;
  const pendingQueue = [];

  /**
   * Pushes one real notification for the signed-in user. Call this right
   * after a save/update/submit action has actually succeeded -- never
   * optimistically, and never to restate bundled sample data.
   * @param {{title:string, message?:string, icon?:string, section?:string, id?:string}} notification
   */
  window.B2BNotify = function (notification) {
    if (!notification || !notification.title) return;
    const entry = {
      id: notification.id || `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      icon: notification.icon || 'bell',
      title: String(notification.title),
      message: String(notification.message || ''),
      section: notification.section || '',
      createdAt: new Date().toISOString()
    };
    if (live) live.push(entry);
    else pendingQueue.push(entry);
  };

  function initialize() {
    const originalButton = document.querySelector('.notification-btn');
    const user = getUser();
    if (!originalButton || !user) return;

    const storageIdentity = user.email || user.name || user.role;
    const dataKey = `b2b-notifications:${storageIdentity}`;
    const readKey = `b2b-read-notifications:${storageIdentity}`;

    let notifications = [];
    try {
      notifications = JSON.parse(localStorage.getItem(dataKey) || '[]');
      if (!Array.isArray(notifications)) notifications = [];
    } catch (_) {
      notifications = [];
    }
    let readIds = new Set();
    try {
      readIds = new Set(JSON.parse(localStorage.getItem(readKey) || '[]'));
    } catch (_) {
      readIds = new Set();
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'notification-wrapper';
    wrapper.innerHTML = `
      <button class="icon-btn notification-btn" type="button" aria-label="Notifications" aria-expanded="false" aria-controls="notificationDropdown">
        <i data-lucide="bell"></i><span class="notification-count" aria-hidden="true"></span>
      </button>
      <section class="notification-dropdown" id="notificationDropdown" aria-label="Notifications">
        <div class="notification-header">
          <div><strong>Notifications</strong><span class="notification-summary"></span></div>
          <button class="notification-mark-all" type="button">Mark all as read</button>
        </div>
        <div class="notification-list"></div>
      </section>`;

    const oldWrapper = originalButton.closest('.notification-wrapper');
    if (oldWrapper) oldWrapper.replaceWith(wrapper);
    else originalButton.replaceWith(wrapper);

    const button = wrapper.querySelector('.notification-btn');
    const dropdown = wrapper.querySelector('.notification-dropdown');
    const list = wrapper.querySelector('.notification-list');
    const count = wrapper.querySelector('.notification-count');
    const summary = wrapper.querySelector('.notification-summary');
    const markAll = wrapper.querySelector('.notification-mark-all');

    function persistData() {
      localStorage.setItem(dataKey, JSON.stringify(notifications.slice(0, MAX_NOTIFICATIONS)));
    }
    function persistRead() {
      localStorage.setItem(readKey, JSON.stringify(Array.from(readIds)));
    }

    function updateStatus() {
      const unread = notifications.filter((notification) => !readIds.has(notification.id)).length;
      count.textContent = unread > 9 ? '9+' : String(unread);
      count.hidden = unread === 0;
      summary.textContent = notifications.length ? (unread ? `${unread} unread` : 'All caught up') : '';
      markAll.hidden = unread === 0;
      button.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications, no unread items');
    }

    function render() {
      if (!notifications.length) {
        list.innerHTML = '<p class="notification-empty">No notifications yet. Updates you make will appear here.</p>';
        updateStatus();
        return;
      }
      list.innerHTML = notifications.map((notification) => {
        const unread = !readIds.has(notification.id);
        return `<button class="notification-item${unread ? ' unread' : ''}" type="button" data-notification-id="${escapeHtml(notification.id)}" data-section="${escapeHtml(notification.section)}">
          <i data-lucide="${escapeHtml(notification.icon)}"></i>
          <span class="notification-copy"><strong>${escapeHtml(notification.title)}</strong><span>${escapeHtml(notification.message)}</span><small>${escapeHtml(relativeTime(notification.createdAt))}</small></span>
          ${unread ? '<span class="notification-unread" aria-label="Unread"></span>' : ''}
        </button>`;
      }).join('');
      updateStatus();
      if (window.lucide) window.lucide.createIcons({ nodes: [wrapper] });
    }

    function close() {
      dropdown.classList.remove('show');
      button.setAttribute('aria-expanded', 'false');
    }

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = dropdown.classList.toggle('show');
      button.setAttribute('aria-expanded', String(open));
      if (open) render(); // refresh relative "time ago" text each time it's opened
    });

    list.addEventListener('click', (event) => {
      const item = event.target.closest('.notification-item');
      if (!item) return;
      readIds.add(item.dataset.notificationId);
      persistRead();
      render();
      close();
      if (item.dataset.section) document.querySelector(`.nav-item[data-section="${item.dataset.section}"]`)?.click();
    });

    markAll.addEventListener('click', (event) => {
      event.stopPropagation();
      notifications.forEach((notification) => readIds.add(notification.id));
      persistRead();
      render();
    });

    dropdown.addEventListener('click', (event) => event.stopPropagation());
    document.addEventListener('click', close);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dropdown.classList.contains('show')) {
        close();
        button.focus();
      }
    });

    live = {
      push(entry) {
        notifications.unshift(entry);
        if (notifications.length > MAX_NOTIFICATIONS) notifications.length = MAX_NOTIFICATIONS;
        persistData();
        render();
      }
    };
    pendingQueue.splice(0).forEach((entry) => live.push(entry));

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();

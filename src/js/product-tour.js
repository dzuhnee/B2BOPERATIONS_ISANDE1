(() => {
  const role = document.documentElement.dataset.role || 'Team member';
  const roleCopy = {
    'Business Development': ['Review site applications and expansion opportunities.', 'Compare location viability and supporting analysis.', 'Prepare recommendations and track archived sites.'],
    'Operations Head': ['Review proposals assigned for operational assessment.', 'Track approval progress and cross-functional decisions.', 'Resolve items flagged for attention and review reports.'],
    'HR Specialist': ['Review workforce and recruitment overview.', 'Manage applicants, training batches, and certification.', 'Coordinate deployment, follow-ups, and reports.'],
    'Store Trainer': ['Review training delivery and learner progress.', 'Manage training batches, sessions, and assessments.', 'Track certifications and use reports to plan follow-ups.'],
    'Store Manager': ['Check your branch launch readiness and current status.', 'Coordinate readiness tasks and resolve launch issues.', 'Request opening clearance and submit post-launch reports.'],
    'Supply Chain Officer': ['Review branch supply readiness and delivery status.', 'Record receiving, inventory, and supplier issues.', 'Confirm launch supply requirements and review reports.'],
    'Area Manager': ['Review branch performance and daily reporting.', 'Coordinate incident response and corrective actions.', 'Monitor attention items and compare area reports.'],
    'Engineering Head': ['Review assigned site proposals and engineering scope.', 'Track approval progress and items needing attention.', 'Record decisions and review engineering reports.'],
    'Executive Management': ['Scan executive overview and portfolio health.', 'Review branch expansion and performance analytics.', 'Follow executive alerts and open management reports.'],
    'Finance Head': ['Review assigned proposals and financial exposure.', 'Track approval progress and financial decisions.', 'Resolve attention items and review finance reports.'],
    'Legal Head': ['Review assigned proposals and legal considerations.', 'Track approval progress and outstanding legal items.', 'Resolve attention items and review legal reports.']
  };
  const copy = roleCopy[role] || ['Review your dashboard overview.', 'Explore the work areas available to your role.', 'Check attention items and reports.'];
  const nav = [...document.querySelectorAll('.nav-item[data-section]')].filter(item => item.dataset.section !== 'settings');
  const first = nav.find(item => item.dataset.section === 'overview') || nav[0];
  const sectionFor = (word, fallback) => nav.find(item => `${item.dataset.section} ${item.innerText}`.toLowerCase().includes(word)) || nav[fallback] || first;
  const targets = [first, sectionFor('attention', 1), sectionFor('report', nav.length - 1), document.querySelector('.user-profile')].filter(Boolean);
  const descriptions = [...copy, 'Your account menu shows your signed-in role and account options.'];
  const sectionKeys = ['Overview', 'Needs Attention', 'Reports', 'Account'];
  const style = document.createElement('link');
  style.rel = 'stylesheet'; style.href = 'css/product-tour.css'; document.head.append(style);
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.className = 'tour-launcher'; trigger.innerHTML = '<span aria-hidden="true">✦</span> Take a tour'; trigger.setAttribute('aria-label', `Take the ${role} dashboard tour`);
  document.querySelector('.topbar-actions')?.prepend(trigger);
  const layer = document.createElement('div');
  layer.className = 'tour-layer'; layer.hidden = true;
  layer.innerHTML = '<div class="tour-backdrop"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourDescription"><div class="tour-card-top"><span class="tour-kicker">ROLE-BASED PRODUCT TOUR</span><button type="button" class="tour-close" aria-label="Close tour">×</button></div><p class="tour-count"></p><h2 id="tourTitle"></h2><p id="tourDescription"></p><div class="tour-progress" aria-hidden="true"></div><div class="tour-controls"><button class="tour-skip" type="button">Skip tour</button><div><button class="tour-back" type="button">Back</button><button class="tour-next" type="button">Next</button></div></div></div>';
  document.body.append(layer);
  const card = layer.querySelector('.tour-card'), next = layer.querySelector('.tour-next'), back = layer.querySelector('.tour-back');
  let step = 0, previousFocus;
  function render() {
    targets.forEach(target => target.classList.remove('tour-spotlight'));
    const target = targets[step];
    const section = target?.dataset.section;
    if (section && document.querySelector(`.page-content[data-current-section]`)?.dataset.currentSection !== section) target.click();
    if (target) { target.classList.add('tour-spotlight'); target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    layer.querySelector('.tour-count').textContent = `STEP ${step + 1} OF ${targets.length}`;
    layer.querySelector('#tourTitle').textContent = sectionKeys[step] || 'Your account';
    layer.querySelector('#tourDescription').textContent = descriptions[step] || '';
    layer.querySelector('.tour-progress').innerHTML = targets.map((_, index) => `<span class="${index <= step ? 'is-complete' : ''}"></span>`).join('');
    back.disabled = step === 0;
    next.textContent = step === targets.length - 1 ? 'Finish tour' : 'Next';
    requestAnimationFrame(() => {
      const rect = target?.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      if (rect && rect.width && rect.height && innerWidth > 700) {
        const left = Math.min(Math.max(24, rect.right + 18), innerWidth - cardRect.width - 24);
        const top = Math.min(Math.max(24, rect.top), innerHeight - cardRect.height - 24);
        card.style.left = `${left}px`; card.style.top = `${top}px`; card.style.transform = 'none';
      } else { card.style.left = '50%'; card.style.top = '50%'; card.style.transform = 'translate(-50%, -50%)'; }
    });
  }
  function close() {
    layer.hidden = true; document.body.classList.remove('tour-open'); targets.forEach(target => target.classList.remove('tour-spotlight'));
    if (previousFocus?.isConnected) previousFocus.focus();
  }
  function start() { previousFocus = document.activeElement; step = 0; layer.hidden = false; document.body.classList.add('tour-open'); render(); layer.querySelector('.tour-close').focus(); }
  trigger.addEventListener('click', start);
  next.addEventListener('click', () => { if (step === targets.length - 1) close(); else { step++; render(); } });
  back.addEventListener('click', () => { if (step > 0) { step--; render(); } });
  layer.querySelectorAll('.tour-close,.tour-skip,.tour-backdrop').forEach(control => control.addEventListener('click', close));
  document.addEventListener('keydown', event => { if (layer.hidden) return; if (event.key === 'Escape') close(); if (event.key === 'ArrowRight') next.click(); if (event.key === 'ArrowLeft') back.click(); });
  if (sessionStorage.getItem(`tour-seen:${role}`) !== '1') {
    const observer = new MutationObserver(() => {
      if (!document.documentElement.classList.contains('auth-pending')) { observer.disconnect(); sessionStorage.setItem(`tour-seen:${role}`, '1'); setTimeout(start, 700); }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (!document.documentElement.classList.contains('auth-pending')) { observer.disconnect(); sessionStorage.setItem(`tour-seen:${role}`, '1'); setTimeout(start, 700); }
  }
})();

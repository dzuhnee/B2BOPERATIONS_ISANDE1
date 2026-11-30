(() => {
  const role = document.documentElement.dataset.role || 'Team member';
  const navItems = [...document.querySelectorAll('.nav-item[data-section]')].filter(item => !item.closest('#beePanel'));
  if (!navItems.length || document.getElementById('beeLauncher')) return;
  const roleGuides = {
    'Business Development': 'I can help you find site applications, viability analysis, recommendations, archived sites, and reports.',
    'Operations Head': 'I can help you find assigned proposals, approval progress, items needing attention, and reports.',
    'HR Specialist': 'I can help you find applicants, training batches, certification, deployment, attention items, and reports.',
    'Store Trainer': 'I can help you find training batches, sessions, assessments, certifications, progress, and reports.',
    'Store Manager': 'I can help you find launch readiness, tasks, issues, opening clearance, and post-launch reports.',
    'Supply Chain Officer': 'I can help you find supply readiness, deliveries, receiving, inventory, supplier issues, and launch confirmation.',
    'Area Manager': 'I can help you find branches, daily reports, incidents, corrective actions, performance, and attention items.',
    'Engineering Head': 'I can help you find assigned proposals, approval progress, attention items, and engineering reports.',
    'Executive Management': 'I can help you find portfolio overview, branch expansion, performance analytics, executive alerts, and reports.',
    'Finance Head': 'I can help you find assigned proposals, approval progress, attention items, and finance reports.',
    'Legal Head': 'I can help you find assigned proposals, approval progress, attention items, and legal reports.'
  };
  const launcher = document.createElement('button');
  launcher.id='beeLauncher'; launcher.className='bee-launcher'; launcher.type='button'; launcher.setAttribute('aria-label','Ask Bee, your dashboard assistant');
  const beeIcon='<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="bee-wing" d="M14 12C9 4 5 7 7 12c1 2 3 3 6 3m5-3c5-8 9-5 7 0-1 2-3 3-6 3"/><path d="M16 12c-4 0-7 3-7 8s3 8 7 8 7-3 7-8-3-8-7-8Z"/><path d="M9.5 18h13m-12.5 5h12M13 11l-2-3m8 3 2-3"/></svg>';
  launcher.innerHTML=`<span class="bee-launcher-icon">${beeIcon}</span><span>Ask Bee</span><span class="bee-launcher-dot" aria-hidden="true"></span>`;
  const panel=document.createElement('section'); panel.id='beePanel'; panel.className='bee-panel'; panel.hidden=true; panel.setAttribute('aria-label',`${role} conversational assistant`);
  panel.innerHTML=`<header class="bee-header"><div class="bee-avatar" aria-hidden="true">${beeIcon}</div><div class="bee-heading"><strong>Ask Bee</strong><span>${role} assistant <i></i> Ready to help</span></div><button class="bee-close" type="button" aria-label="Close assistant">×</button></header><div class="bee-tour-slot"></div><div class="bee-messages" role="log" aria-live="polite" aria-relevant="additions"></div><div class="bee-suggestions"><button type="button" data-bee-prompt="Where should I start?">Where should I start?</button><button type="button" data-bee-prompt="Show me reports">Find reports</button></div><form class="bee-form"><label class="sr-only" for="beeInput">Ask a question</label><input id="beeInput" type="text" placeholder="Ask where to find something…" autocomplete="off" maxlength="240"><button type="submit" aria-label="Send question"><span>↑</span></button></form><p class="bee-disclaimer">I can guide you around the app. I can’t access live records.</p>`;
  document.body.append(launcher,panel);
  const tourTrigger=document.querySelector('.tour-launcher');
  if(tourTrigger){
    panel.querySelector('.bee-tour-slot').append(tourTrigger);
    tourTrigger.addEventListener('click',()=>{panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.focus();},{capture:true});
  }
  const messages=panel.querySelector('.bee-messages'), input=panel.querySelector('#beeInput');
  const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const addMessage=(text,who='bee',item=null)=>{
    const bubble=document.createElement('div'); bubble.className=`bee-message bee-message-${who}`;
    bubble.innerHTML=`<div class="bee-bubble">${escapeHtml(text)}${item?`<button class="bee-jump" type="button" data-bee-section="${escapeHtml(item.dataset.section)}">Open ${escapeHtml(item.innerText.trim().replace(/\s+/g,' '))}<span aria-hidden="true"> ↗</span></button>`:''}</div>`;
    messages.append(bubble); messages.scrollTop=messages.scrollHeight;
  };
  const sectionText=item=>`${item.dataset.section} ${item.innerText}`.toLowerCase().replace(/\s+/g,' ');
  function findTarget(question){
    const q=question.toLowerCase();
    const aliases={
      overview:['start','overview','home','dashboard','summary'], report:['report','export','download','analytics'], attention:['attention','urgent','alert','issue','problem','follow up'],
      applicant:['applicant','recruit','hiring','candidate','employee'], batch:['batch','cohort'], session:['session','attendance','class'], assess:['assessment','score','exam','competency'], certif:['certif','license','retrain','coaching'], deploy:['deploy','deployment','release','staffing'],
      proposal:['proposal','approval','site application','expansion application'], progress:['approval progress','workflow','approval status'], viability:['viability','analysis','location score'], recommend:['recommendation'], archive:['archive'],
      readiness:['readiness','ready','launch checklist'], task:['task','to do','checklist'], issue:['issue','blocker'], clearance:['clearance','opening'], postlaunch:['post launch','daily report'], branch:['branch','store'], incident:['incident'], action:['corrective action'], performance:['performance'],
      delivery:['deliver','shipment'], receiving:['receiv'], inventory:['inventory','stock'], supplier:['supplier'], launch:['launch confirmation'], alert:['executive alert']
    };
    let best=null, score=0;
    for(const item of navItems){
      const text=sectionText(item); let current=0;
      for(const [key,words] of Object.entries(aliases)) if(words.some(word=>q.includes(word)) && text.includes(key)) current+=3;
      const label=text.split(' ').filter(word=>word.length>3 && q.includes(word)).length; current+=label*2;
      if(current>score){score=current;best=item;}
    }
    return score?best:null;
  }
  function answer(question){
    const q=question.toLowerCase();
    if(/\b(hello|hi|hey|good morning|good afternoon)\b/.test(q)){addMessage(`Hi! I’m here to help you navigate your ${role} dashboard. What are you looking for?`);return;}
    if(/\b(live|record|records|data|status|how many|who is|which branch|current)\b/.test(q) && !/where|find|open|go to|navigate/.test(q)){
      addMessage('I can guide you to the right section, but I can’t read live records or account data. Tell me what you want to find and I’ll point you there.');return;
    }
    const target=findTarget(q);
    if(target){addMessage(`For ${role}, open “${target.innerText.trim().replace(/\s+/g,' ')}” to work on that.`, 'bee', target);return;}
    if(/where|start|help|do|find|navigate|what can/.test(q)){
      const choices=navItems.slice(0,4).map(item=>item.innerText.trim().replace(/\s+/g,' ')).join(', ');
      addMessage(`I can help with ${choices || 'your dashboard sections'}, plus the role-specific areas listed in your sidebar. Try asking for a section by name, such as “Where are my reports?”`);return;
    }
    addMessage(`I’m set up to help you navigate the ${role} dashboard. Try a section name such as “reports,” “attention,” or “${navItems[1]?.innerText.trim().replace(/\s+/g,' ') || 'overview'}.”`);
  }
  function open(){panel.hidden=false;launcher.setAttribute('aria-expanded','true');input.focus();if(!messages.childElementCount){addMessage(`Hi! I’m Bee, your ${role} guide. Ask where to find a task, or what a dashboard area is for.`);addMessage(roleGuides[role] || 'I can help you find your way around this dashboard.');}}
  function close(){panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.focus();}
  launcher.setAttribute('aria-expanded','false'); launcher.addEventListener('click',open); panel.querySelector('.bee-close').addEventListener('click',close);
  panel.querySelector('.bee-form').addEventListener('submit',event=>{event.preventDefault();const text=input.value.trim();if(!text)return;addMessage(text,'user');input.value='';answer(text);});
  panel.querySelectorAll('[data-bee-prompt]').forEach(button=>button.addEventListener('click',()=>{const text=button.dataset.beePrompt;addMessage(text,'user');answer(text);}));
  panel.addEventListener('click',event=>{const button=event.target.closest('[data-bee-section]');if(!button)return;close();document.querySelector(`.nav-item[data-section="${CSS.escape(button.dataset.beeSection)}"]`)?.click();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)close();});
})();

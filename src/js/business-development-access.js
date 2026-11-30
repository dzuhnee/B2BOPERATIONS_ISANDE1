/* Persona-local accessibility, draft protection and evidence access. */
(() => {
    const form=document.getElementById('siteProposalForm');
    const fieldIds=['locationSearch','latitude','longitude','formattedAddress','municipality','province'];
    let confirmed=null, assessmentFingerprint='';
    const locationFingerprint=()=>JSON.stringify(fieldIds.map(id=>document.getElementById(id)?.value.trim()));
    const assessmentKey=window.bdAssessmentKey=()=>JSON.stringify([...fieldIds,'monthlyRent','leaseTerm','lotArea','floorArea','frontage','parkingSlots','propertyType','analysisRadius'].map(id=>document.getElementById(id)?.value));
    window.bdProposalError=message=>{
        const node=document.getElementById('proposalError');
        node.textContent=message;
        if(message) node.focus();
    };
    window.bdClearAssessment=()=>{
        for(const id of ['viabilityScore','footTrafficScore','accessibilityScore','footTrafficBreakdown','accessibilityBreakdown','competitorBreakdown','leaseBreakdown','propertyBreakdown','competitorCount','mallCount','schoolCount','transportCount']){const node=document.getElementById(id);if(node)node.textContent='—';}
        document.getElementById('viabilityStatus').textContent='Assessment required';
        document.getElementById('viabilityExplanation').textContent='Confirm the location and assess the current site details.';
        document.getElementById('analysisState').textContent='Not assessed';
    };
    window.bdInvalidateLocation=()=>{
        confirmed=null;currentProposalAssessment=null;window.bdClearAssessment();
        document.getElementById('submitProposalBtn').disabled=true;
    };
    window.bdConfirmLocation=()=>{
        confirmed=locationFingerprint();currentProposalAssessment=null;window.bdClearAssessment();
        document.getElementById('submitProposalBtn').disabled=true;
    };
    window.bdValidateLocation=()=>{
        const lat=document.getElementById('latitude'),lng=document.getElementById('longitude');
        if(!confirmed || confirmed!==locationFingerprint() || !lat.value || !lng.value || !Number.isFinite(+lat.value) || !Number.isFinite(+lng.value) || Math.abs(+lat.value)>90 || Math.abs(+lng.value)>180){
            window.bdProposalError('The address and map pin need confirmation. Search the intended address again or resolve the entered coordinates. Map data does not verify the site.');
            return false;
        }
        if(currentProposalAssessment && assessmentFingerprint!==assessmentKey()){
            currentProposalAssessment=null;
            window.bdProposalError('Site details changed after assessment. Assess the current details before submitting.');
            return false;
        }
        if(document.getElementById('formattedAddress').value.length>200){window.bdProposalError('The selected map address exceeds the existing 200-character application limit. Search for a more specific address. The address has not been shortened or replaced.');return false;}
        window.bdProposalError('');return true;
    };
    // Track the inputs used by an assessment, including changes made while it is loading.
    document.getElementById('runAnalysis').addEventListener('click',()=>{assessmentFingerprint=assessmentKey();});
    form.addEventListener('input',event=>{
        window.bdDraftDirty=true;
        if(event.target.id!=='siteName' && event.target.type!=='file'){
            currentProposalAssessment=null;window.bdClearAssessment();
            document.getElementById('submitProposalBtn').disabled=true;
        }
        persistDraft();
    });
    form.addEventListener('change',persistDraft);
    window.bdPersistDraft=persistDraft;
    function persistDraft(){
        const values={};
        form.querySelectorAll('input,select,textarea').forEach(input=>{
            if(input.id && !['file','submit','button'].includes(input.type)) values[input.id]=input.value;
        });
        try{sessionStorage.setItem('bdProposalDraft',JSON.stringify({values,id:window.bdDraftId,submittedAt:window.bdDraftSubmittedAt}));}catch{window.bdProposalError('This browser cannot store a draft. Keep this page open until the proposal is saved.');}
    }
    try{
        const draft=JSON.parse(sessionStorage.getItem('bdProposalDraft')||'null');
        if(draft){Object.entries(draft.values||{}).forEach(([id,value])=>{const input=document.getElementById(id);if(input && input.type!=='file') input.value=value;});window.bdDraftId=draft.id;window.bdDraftSubmittedAt=draft.submittedAt;window.bdDraftDirty=true;
            window.bdProposalError('Draft restored. Reconfirm the map location, assess the site, and reattach files before submission.');}
    }catch{}
    window.addEventListener('beforeunload',event=>{if(window.bdDraftDirty || window.bdSubmitting){event.preventDefault();event.returnValue='';}});
    const coordinateButton=Object.assign(document.createElement('button'),{type:'button',className:'secondary-btn',textContent:'Resolve entered coordinates'});
    document.getElementById('locationResults').after(coordinateButton);
    coordinateButton.addEventListener('click',()=>{
        const lat=Number(document.getElementById('latitude').value),lng=Number(document.getElementById('longitude').value);
        if(!document.getElementById('latitude').value || !document.getElementById('longitude').value || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180){window.bdProposalError('Enter latitude from −90 to 90 and longitude from −180 to 180.');return;}
        updateProposalCoordinates(lat,lng);placeProposalMarker(lat,lng,false);reverseProposalLocation(lat,lng);
    });
    window.bdSyncNavigation=section=>{window.bdCurrentSection=section;document.querySelectorAll('.nav-item[data-section]').forEach(item=>{
        const active=item.dataset.section===section;
        item.classList.toggle('active',active);
        if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    });};
    window.bdSyncNavigation('overview');
    const search=document.getElementById('globalSearch');
    let filterTerm='';
    const applyFilter=()=>{
        document.querySelectorAll('#pageContent .site-card-action').forEach(card=>card.hidden=!!filterTerm && !card.textContent.toLowerCase().includes(filterTerm));
        let status=document.getElementById('bdFilterStatus');
        if(filterTerm && document.querySelector('#pageContent .application-grid')){
            if(!status){status=Object.assign(document.createElement('p'),{id:'bdFilterStatus'});status.setAttribute('role','status');document.querySelector('#pageContent .application-grid').before(status);}
            const visible=[...document.querySelectorAll('#pageContent .site-card-action')].filter(c=>!c.hidden).length;
            status.textContent=visible+' matching applications';
        } else status?.remove();
    };
    search?.addEventListener('input',()=>{filterTerm=search.value.trim().toLowerCase();applyFilter();});
    const addRefresh=()=>{
        if(!['overview','applications','archives','recommendations'].includes(window.bdCurrentSection) || document.getElementById('bdRefreshApplications'))return;
        const header=document.querySelector('#pageContent .page-header');if(!header)return;
        const button=Object.assign(document.createElement('button'),{id:'bdRefreshApplications',type:'button',className:'secondary-btn',textContent:'Refresh applications'});
        button.onclick=async()=>{
            button.disabled=true;button.textContent='Refreshing…';
            try{await window.bdBackend.reload();handleNavigation(window.bdCurrentSection);document.getElementById('applicationCount').textContent=businessDevelopmentData.applications.length;document.getElementById('bdArchiveCount').textContent=businessDevelopmentData.archives.length;}
            catch(error){const message=Object.assign(document.createElement('p'),{className:'bd-error',textContent:'Refresh failed. The previous snapshot remains visible. Retry refresh before submitting or exporting.'});message.setAttribute('role','alert');header.after(message);button.disabled=false;button.textContent='Retry refresh';}
        };header.append(button);
    };
    const contentObserver=new MutationObserver(()=>{contentObserver.disconnect();applyFilter();addRefresh();contentObserver.observe(document.getElementById('pageContent'),{childList:true});});
    contentObserver.observe(document.getElementById('pageContent'),{childList:true});
    document.addEventListener('click',event=>{
        if(window.bdSubmitting && (event.target.matches('.modal') || event.target.closest('[data-close-modal]'))){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    document.addEventListener('keydown',event=>{
        if(event.key!=='Escape')return;
        if(window.bdSubmitting){event.preventDefault();event.stopImmediatePropagation();return;}
        const modal=[...document.querySelectorAll('.modal.open')].at(-1);
        if(modal){event.preventDefault();event.stopImmediatePropagation();B2B.closeModal(modal.id);}
    },true);
    document.addEventListener('click',event=>{
        const review=event.target.closest('[data-bd-review]');
        if(review)openSiteDetails(review.dataset.bdReview);
        if(event.target.closest('#viewSubmittedSiteBtn'))window.bdSyncNavigation('applications');
        if(event.target.closest('#newSiteProposalBtn'))window.bdDraftDirty=true;
    });
    const mobile=matchMedia('(max-width:800px)');
    const sidebar=document.getElementById('sidebar'),main=document.querySelector('.main-content'),menu=document.getElementById('menuBtn');
    const closeNav=Object.assign(document.createElement('button'),{type:'button',className:'bd-close-navigation',textContent:'Close navigation'});
    sidebar.prepend(closeNav);
    function navigationAccess(){
        const open=mobile.matches && sidebar.classList.contains('open');
        sidebar.inert=mobile.matches && !open;
        main.inert=open;
        menu.setAttribute('aria-expanded',String(open));
        menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');
    }
    closeNav.onclick=()=>{sidebar.classList.remove('open');navigationAccess();menu.focus();};
    mobile.addEventListener('change',navigationAccess);
    new MutationObserver(navigationAccess).observe(sidebar,{attributes:true,attributeFilter:['class']});
    menu.addEventListener('click',()=>{navigationAccess();if(sidebar.classList.contains('open'))closeNav.focus();});
    document.addEventListener('keydown',event=>{
        if(mobile.matches && sidebar.classList.contains('open') && event.key==='Escape'){sidebar.classList.remove('open');navigationAccess();menu.focus();}
        if(mobile.matches && sidebar.classList.contains('open') && event.key==='Tab'){
            const nodes=[...sidebar.querySelectorAll('button')].filter(n=>n.getClientRects().length);
            if(event.shiftKey && document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1).focus();}
            else if(!event.shiftKey && document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0].focus();}
        }
    });
    navigationAccess();
    // Keep shared utilities read-only; focus containment is local to these dialogs.
    const observer=new MutationObserver(()=>{
        document.querySelectorAll('.table-wrap').forEach(n=>{n.tabIndex=0;n.setAttribute('role','region');n.setAttribute('aria-label','Scrollable data table');});
        const opened=[...document.querySelectorAll('.modal.open')];
        document.querySelector('.app-shell').inert=opened.length>0;
        document.body.style.overflow=opened.length?'hidden':'';
        document.querySelectorAll('.modal').forEach(modal=>{
            modal.inert=modal.classList.contains('open') && modal!==opened.at(-1);
            if(modal.classList.contains('open'))modal.setAttribute('aria-hidden',String(modal!==opened.at(-1)));
            if(modal.classList.contains('open') && !modal.dataset.bdFocused){
                modal.dataset.bdFocused='true';modal._bdReturnFocus=document.activeElement;
                modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
                const title=modal.querySelector('h2,h3');if(title){title.id ||= modal.id+'Title';modal.setAttribute('aria-labelledby',title.id);}
            }else if(!modal.classList.contains('open') && modal.dataset.bdFocused){
                delete modal.dataset.bdFocused;
                const target=modal._bdReturnFocus;
                if(target?.isConnected && !target.closest('.modal:not(.open)'))target.focus();
                else if(!opened.length)document.getElementById('pageContent').focus();
            }
        });
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
    document.addEventListener('keydown',event=>{
        const modal=[...document.querySelectorAll('.modal.open')].at(-1);
        if(!modal || event.key!=='Tab')return;
        const focusable=[...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);
        const first=focusable[0],last=focusable.at(-1);
        if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){event.preventDefault();last?.focus();}
        else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){event.preventDefault();first?.focus();}
    });
    // Visible keyboard-accessible file inputs are kept in the existing upload zones.
    form.querySelectorAll('input[type="file"]').forEach(input=>input.setAttribute('aria-describedby','proposalError'));
    form.addEventListener('invalid',event=>{event.target.setAttribute('aria-invalid','true');window.bdProposalError('Check the highlighted required field: '+(event.target.labels?.[0]?.textContent.trim() || event.target.id));},true);
    form.addEventListener('input',event=>event.target.removeAttribute('aria-invalid'));
    window.bdLoadDocuments=async id=>{
        const node=document.getElementById('bdDocuments');
        if(!node)return;
        try{
            if(!window.siteDocuments)throw new Error('Document service is still loading.');
            const documents=await window.siteDocuments.listSiteDocuments(id);
            if(!node.isConnected)return;
            node.replaceChildren();
            if(!documents.length){node.textContent='No attached documents were returned for this application.';return;}
            documents.forEach(meta=>{
                const row=document.createElement('p');
                const button=Object.assign(document.createElement('button'),{type:'button',className:'secondary-btn',textContent:'Open '+meta.name});
                button.addEventListener('click',async()=>{button.disabled=true;try{await window.siteDocuments.openSiteDocument(meta);}catch(error){window.bdDocumentError(node,id,error.message);}finally{button.disabled=false;}});
                row.append(button);node.append(row);
            });
        }catch(error){window.bdDocumentError(node,id,error.message);}
    };
    window.bdDocumentError=(node,id,message)=>{
        node.replaceChildren(Object.assign(document.createElement('p'),{textContent:message}));
        node.firstChild.setAttribute('role','alert');
        const retry=Object.assign(document.createElement('button'),{type:'button',className:'secondary-btn',textContent:'Retry documents'});
        retry.onclick=()=>window.bdLoadDocuments(id);node.append(retry);
    };
})();

/* Business Development reports share one model for preview, CSV and print. */
(() => {
    const selection={type:'register',from:'',to:''};
    window.renderBDReports=()=>{
        const e=BDUI.escape;
        document.getElementById('pageContent').innerHTML=`<div class="page-header"><div><h1>Business Development Reports</h1><p class="subtitle">Registers of site applications and recorded department review progress.</p></div></div>
        <section class="dashboard-section"><div class="bd-report-controls"><label>Report type<select id="bdReportType"><option value="register">Site Application Register</option><option value="progress">Site Evaluation &amp; Approval Progress</option></select></label><label>Period from<input type="date" id="bdReportFrom" value="${e(selection.from)}"></label><label>Period to<input type="date" id="bdReportTo" value="${e(selection.to)}"></label></div><div class="bd-report-controls"><p>Inclusive period uses <strong>application submission date</strong> (Asia/Manila). Legacy records use submittedDate when submittedAt is absent. Undated records appear only with no date limits. Review dates do not change the report period.</p><p>Scope: site applications returned by Firestore to this account. Unchanged bundled fixtures without authored metadata or attached evidence are hidden. This is not a verified-site or launch-readiness certification.</p><div class="bd-report-actions"><button class="csv-download-btn" id="bdCSV">Download CSV</button><button class="secondary-btn" id="bdPrint">Print / Save as PDF</button><button class="secondary-btn" id="bdReportRefresh">Refresh records</button></div><p id="bdReportError" class="bd-error" role="alert"></p><p id="bdReportSummary" role="status"></p></div><div id="bdReportPreview"></div></section>`;
        document.getElementById('bdReportType').value=selection.type;
        for(const [id,key] of [['bdReportType','type'],['bdReportFrom','from'],['bdReportTo','to']])document.getElementById(id).addEventListener('change',event=>{selection[key]=event.target.value;preview();});
        document.getElementById('bdCSV').onclick=()=>exportReport(false);
        document.getElementById('bdPrint').onclick=()=>exportReport(true);
        document.getElementById('bdReportRefresh').onclick=async event=>{
            const button=event.currentTarget;button.disabled=true;
            try{await window.bdBackend.reload();preview();}catch(error){document.getElementById('bdReportError').textContent='Refresh failed. The previous snapshot remains visible. Retry refresh before exporting.';document.getElementById('bdCSV').disabled=true;document.getElementById('bdPrint').disabled=true;}finally{button.disabled=false;}
        };
        preview();
    };
    function model(){
        if(window.bdLoadState!=='ready')throw new Error('Applications are unavailable. Refresh records and retry.');
        return BDUI.reportModel(window.businessDevelopmentData.applications,selection);
    }
    function table(report){const e=BDUI.escape;return `<table class="${report.columns.length===8?'bd-report-progress':'bd-report-register'}"><thead><tr>${report.columns.map(c=>`<th scope="col">${e(c)}</th>`).join('')}</tr></thead><tbody>${report.rows.map(row=>`<tr>${row.map(value=>`<td>${e(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
    function preview(){
        const error=document.getElementById('bdReportError');error.textContent='';
        try{
            const report=model();
            document.getElementById('bdReportSummary').textContent=`${report.records.length} applications in the selected period. ${report.missingDates} records have no usable submission date.`;
            document.getElementById('bdReportPreview').innerHTML=report.rows.length?`<div class="table-wrap" tabindex="0" role="region" aria-label="Report register, scroll for more columns">${table(report)}</div>`:'<p class="bd-empty">No applications match this reporting period.</p>';
            document.getElementById('bdCSV').disabled=false;document.getElementById('bdPrint').disabled=false;
        }catch(err){error.textContent=err.message;document.getElementById('bdReportPreview').replaceChildren();document.getElementById('bdCSV').disabled=true;document.getElementById('bdPrint').disabled=true;}
    }
    async function exportReport(print){
        const error=document.getElementById('bdReportError');error.textContent='';
        const button=document.getElementById(print?'bdPrint':'bdCSV');
        let tab;
        try{
            const report=model();button.disabled=true;
            const generated=new Date();
            const identifier=`BD-${selection.type==='progress'?'EAP':'SAR'}-${BDUI.day(generated)}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
            const responsible=document.getElementById('userName').textContent.trim() || 'Not available';
            const metadata=[['Report title',report.title],['Report identifier',identifier],['Reporting period',report.period],['Period field','Application submission date; submittedAt, or legacy submittedDate; inclusive Asia/Manila calendar dates'],['Generated',new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'long',timeStyle:'long'}).format(generated)+' (Asia/Manila)'],['Responsible user',responsible],['Responsible department','Business Development · Bee-to-Bee Operations'],['Scope','Site applications returned by Firestore to this account; exact unchanged bundled fixtures without authorship or evidence hidden'],['Unavailable source','Verified-site and store-opening sources are not connected'],['Undated applications in loaded source',report.missingDates]];
            if(!print){
                const rows=[...metadata,[],['Summary','Total'],...report.summary,[],report.columns,...report.rows,[],['Reviewed by','____________________'],['Confidentiality','CONFIDENTIAL — Authorized Bee-to-Bee Operations users only']];
                const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(BDUI.csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
                const url=URL.createObjectURL(blob),link=Object.assign(document.createElement('a'),{href:url,download:identifier+'.csv'});link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
            }
            tab=window.open('','_blank');if(!tab)throw new Error('Allow pop-ups to open the printable report.');
            tab.opener=null;tab.document.title='Preparing Business Development report…';
            tab.document.body.textContent='Loading report logo and styles…';
            const responses=await Promise.all([fetch(new URL('images/b2b-logo.webp',location.href)),fetch(new URL('css/business-development-report.css',location.href))]);
            if(responses.some(response=>!response.ok))throw new Error('Could not load report assets. Check your connection and retry.');
            const logoBlob=await responses[0].blob();
            const logo=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(logoBlob);});
            const styles=await responses[1].text(),e=BDUI.escape;
            tab.document.open();
            tab.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(report.title)} · ${e(identifier)}</title><style>${styles}</style></head><body><div class="report-toolbar"><button id="bdPrintNow">Print / Save as PDF</button></div><header><img src="${e(logo)}" alt="Bee-to-Bee Operations logo"><div><p>Bee-to-Bee Operations</p><h1>${e(report.title)}</h1></div></header><dl class="report-metadata">${metadata.map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl><section><h2>Report Summary</h2><dl class="report-summary">${report.summary.map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl><p>Counts reflect the selected submission period. Recorded department statuses are not proof of site verification, completed construction, or store opening. Missing source fields are shown as “Not available”.</p></section><section><h2>Application Register</h2>${report.rows.length?table(report):'<p>No applications match this period.</p>'}</section><footer><p>Prepared by: ${e(responsible)} · Business Development</p><p>Reviewed by: ____________________ &nbsp; Signature / Date: ____________________</p><p>CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-note">Printed page numbers appear in the PDF page margins.</p></footer></body></html>`);
            tab.document.close();
            tab.document.getElementById('bdPrintNow').onclick=()=>tab.print();
            await tab.document.querySelector('img').decode();
        }catch(err){tab?.close();error.textContent=err.message || 'Report export failed. Retry export.';}finally{button.disabled=false;}
    }
})();

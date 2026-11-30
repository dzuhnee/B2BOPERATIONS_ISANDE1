import {demoRows} from './demo-data.js';
const data=window.departmentHeadData;
data.proposals.splice(0,data.proposals.length,...demoRows('siteApplications').map(application=>({
  id:application.id,site:application.siteName,
  location:[application.municipality,application.province].join(', '),
  submittedBy:application.submittedBy,score:application.aiAnalysis.score,
  classification:application.aiAnalysis.score>=85?'Highly Viable':'Viable',
  stage:'Operations',status:application.status,submitted:application.submittedDate,
  deadline:application.deadline,opening:application.openingDate,
  address:application.formattedAddress,strengths:application.recommendation,
  risks:application.risks,recommendations:application.recommendation,
  documents:[],history:[]
})));
document.getElementById('proposalCount').textContent=String(data.proposals.length);
document.querySelector('.nav-item.active[data-section]')?.click();

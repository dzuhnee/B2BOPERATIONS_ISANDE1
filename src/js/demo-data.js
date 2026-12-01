/* Synthetic, deterministic demonstration records. No workbook records or network data. */
const places = [
  ['Pulilan, Bulacan',14.9011,120.8490],['Mexico, Pampanga',15.0643,120.7194],
  ['Pandi, Bulacan',14.8654,120.9572],['Malolos, Bulacan',14.8433,120.8114],
  ['Paombong, Bulacan',14.8327,120.7905],['Calumpit, Bulacan',14.9167,120.7667],
  ['Bocaue, Bulacan',14.7984,120.9266],['Balagtas, Bulacan',14.8145,120.9099],
  ['San Jose del Monte, Bulacan',14.8139,121.0453],['Apalit, Pampanga',14.9547,120.7584]
];
const first=['Alma','Belen','Cora','Dina','Elena','Faye','Gina','Hazel','Iris','Jessa','Karla','Lina','Mara','Nora','Olive','Pia','Rina','Sara','Tina','Vina'];
const last=['Abad','Bautista','Cruz','Dizon','Estrada','Flores','Garcia','Herrera','Ignacio','Javier','Lorenzo','Mendoza','Navarro','Ocampo','Pascual','Ramos','Santos','Torres','Valdez','Yap'];
const name=i=>`${first[i%first.length]} ${last[Math.floor(i/first.length)%last.length]}`;
const date=i=>new Date(Date.UTC(2026,5,1+i)).toISOString().slice(0,10);
// Spreads branch submission times across a realistic morning reporting window
// (7:30-10:15) instead of every branch reporting at the exact same minute.
const reportMinutes=i=>7*60+30+(i*23)%165;
const reportTime12=i=>{const m=reportMinutes(i),h24=Math.floor(m/60),mm=m%60,period=h24>=12?'PM':'AM',h12=h24%12===0?12:h24%12;return `${h12}:${String(mm).padStart(2,'0')} ${period}`;};
const reportTime24=i=>{const m=reportMinutes(i);return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;};
const trainingDate=i=>new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10);
const id=(prefix,i)=>`${prefix}-${String(i+1).padStart(3,'0')}`;
const branch=i=>({id:i%2?'BR-006':'BR-001',name:i%2?places[1][0]:places[0][0]});
const item=['POS terminal','Freezer unit','Food-grade packaging','Cleaning kit','Safety signage','Kitchen smallwares','Uniform set','Cold storage rack'];
const supplier=['Example Equipment Co.','Sample Food Distribution','Demo Packaging Supply','Illustration Tech Services'];
const issue=['Equipment calibration','Delayed delivery','Inventory count variance','Maintenance follow-up','Training schedule conflict','Safety inspection'];
const rows=(prefix,make,count=80)=>Array.from({length:count},(_,i)=>({id:id(prefix,i),_demo:true,demoLabel:'Sample data — fictional',...make(i)}));
const branchLocations=['Town Center','Public Market','North Junction','South Road','Riverside','Transport Hub','West Commercial','East Commercial'];
const branchName=i=>{const [town,province]=places[i%10][0].split(', ');return `${town} ${branchLocations[Math.floor(i/10)]}, ${province}`;};
const branches=rows('BRANCH',i=>({name:branchName(i),region:places[i%10][0].split(', ')[1],manager:name(i),latitude:places[i%10][1]+Math.floor(i/10)*0.001,longitude:places[i%10][2]+Math.floor(i/10)*0.001,report:`Submitted ${reportTime12(i)}`,score:75+i%25,status:i%5?'Good':'Needs Attention',note:''}));
branches[0].id='BR-001';branches[0].name=places[0][0];branches[0].manager='Ruth Reyes';
branches[1].id='BR-006';branches[1].name=places[1][0];branches[1].manager='Ruth Torres';
const collections={
 areaBranches:branches,
 areaDailyReports:rows('AREA-REPORT',i=>({branch:branches[i].name,date:'2026-12-01',submitted:reportTime12(i),sales:i%3?'On target':'Above target',operations:i%6?'No issues':'Equipment follow-up',status:i%4?'Reviewed':'For Review',note:'Fictional operations summary.',managerNote:''})),
 areaIncidents:rows('AREA-INCIDENT',i=>({title:issue[i%issue.length],branch:branches[i].name,reported:date(i),priority:['Low','Medium','High'][i%3],status:['Monitoring','Resolved','Action Required'][i%3],owner:name(i),note:''})),
 areaCorrectiveActions:rows('AREA-ACTION',i=>({title:`Resolve ${issue[i%issue.length].toLowerCase()}`,branch:branches[i].name,owner:name(i),due:date(i+5),progress:(i%5)*25,status:['In Progress','Monitoring','Overdue','Completed'][i%4],note:''})),
 areaPerformance:branches.map((b,i)=>({id:b.id,branch:b.name,summary:'Sample branch performance',score:b.score,status:b.status,reports:`${5+i%3} / 7`,incidents:i%4,compliance:`${80+i%20}%`,trend:i%2?'Stable':'Improving',note:'',_demo:true,demoLabel:'Sample data — fictional'})),
 supplyDeliveries:rows('DELIVERY',i=>({issueId:i%5===0?id('SUPPLIER-ISSUE',i):'',item:`${item[i%item.length]} · Lot ${String(Math.floor(i/8)+1).padStart(2,'0')}`,branch:branch(i).name,supplier:supplier[i%4],expected:8+i%41,received:i%6===2||i%6===5?8+i%41:i%6===3?6+i%41:0,schedule:new Date(Date.UTC(2026,11,3+Math.floor(i/4))).toISOString().slice(0,10),date:new Date(Date.UTC(2026,11,3+Math.floor(i/4))).toISOString().slice(0,10),status:['Scheduled','In Transit','Received','Incomplete','Delayed','Damaged'][i%6],note:'Fictional sample shipment.',updatedAt:'2026-12-01T09:00:00+08:00'}),160),
 storeReadiness:rows('READINESS',i=>({branchId:branch(i).id,requirement:`${['Food safety','Equipment','Facilities','Staffing','Signage'][i%5]} check ${Math.floor(i/5)+1}`,category:['Food Safety','Equipment','Facilities','People','Signage'][i%5],owner:name(i),evidence:'Sample checklist evidence',status:['Pending','In Progress','Complete'][i%3],mandatory:i%4!==0}),160),
 storeTasks:rows('TASK',i=>({branchId:branch(i).id,task:`Prepare ${item[i%8].toLowerCase()}`,category:'Launch preparation',owner:name(i),due:new Date(Date.UTC(2026,11,2+Math.floor(i/4))).toISOString().slice(0,10),priority:['Low','Medium','High'][i%3],status:['Pending','In Progress','Complete'][i%3]}),160),
 storeIssues:rows('ISSUE',i=>({branchId:branch(i).id,title:issue[i%6],category:'Operations',owner:name(i),priority:['Medium','High','Critical'][i%3],status:['Open','In Progress','Resolved'][i%3],reported:date(i),details:'Fictional issue detail.'}),160),
 storeIncidents:rows('INCIDENT',i=>({branchId:branch(i).id,title:issue[i%6],owner:name(i),priority:'High',status:i%2?'Reported':'Acknowledged',reported:date(i),details:'Fictional incident detail.'}),70),
 storeOperationalLogs:rows('LOG',i=>({branchId:branch(i).id,date:date(i),time:'09:00',type:['Opening','Inventory','Maintenance'][i%3],title:`Daily log ${i+1}`,details:'Fictional branch log.'}),160),
 storeDailyReports:rows('DAILY',i=>({branchId:branch(i).id,branch:`${branch(i).id} — ${branch(i).name}`,reportingDate:new Date(Date.UTC(2026,11,1-Math.floor(i/2))).toISOString().slice(0,10),submissionTime:reportTime24(i),salesStatus:'On target',salesSummary:'Sample sales narrative',attendancePresent:12,attendanceScheduled:13,checklistComplete:'Yes',managerNote:'Sample daily report.'}),160),
 storeCorrectiveActions:rows('CORRECTIVE',i=>({branchId:branch(i).id,issue:issue[i%6],action:'Review and resolve',responsible:name(i),targetDate:new Date(Date.UTC(2026,11,2+Math.floor(i/4))).toISOString().slice(0,10),priority:['Low','Medium','High'][i%3],status:['Open','In Progress','Completed'][i%3],remarks:'Sample action.'}),160)
};
// Keep the first Store Manager incident complete across its register and the
// Area Manager review dialog. This is a fictional but internally consistent case.
Object.assign(collections.storeIncidents[0], {
 branchId:'BR-001',
 title:'Walk-in chiller temperature above safe holding range',
 category:'Equipment / food safety',
 owner:'Andrea Cruz',
 priority:'High',
 status:'Acknowledged',
 reported:'2026-12-01 08:17 AM',
 details:'At 8:17 AM, the Pulilan opening crew recorded 8.6°C in the walk-in chiller, above the 5°C holding limit. Store Manager Andrea Cruz stopped use of the unit, moved 18 sealed dairy and prepared-food items to the verified backup chiller at 2.9°C, and quarantined 6 items pending time-and-temperature checks. Maintenance was contacted at 8:32 AM; no affected product was served or sold.',
 areaManagerNote:'Keep the chiller out of service until maintenance documents the fault and a calibrated probe confirms 0–5°C for two consecutive hours. Record disposition of the 6 quarantined items, attach the temperature log and repair ticket, then request Area Manager clearance before returning the unit to service.'
});
// One shared application lifecycle powers Business Development, all department
// reviews, Executive Management, archives, map coordinates, and report exports.
const siteApplications=rows('SITE',i=>{
 const place=places[i%places.length];
 const siteLocations=['Town Center','Public Market','North Junction','South Road','Riverside','Transport Hub','West Commercial','East Commercial','Central Arcade','Market Extension','Provincial Road','Civic Center','East Junction','West Junction','Station Road','Retail Park'];
 const siteName=`${place[0].split(',')[0]} ${siteLocations[Math.floor(i/places.length)]}`;
 const score=68+i%29;
 const stage=i%5;
 const workflowStatus=Object.fromEntries(['legal','engineering','finance','operations'].map((key,j)=>[key,stage===0?'Approved':stage===1?'Pending Review':stage===2?(j<2?'Approved':'Under Review'):stage===3?(j===2?'Revision Requested':'Pending Review'):(j<3?'Approved':'Pending Review')]));
 const overallStatus=stage===0?'Approved':stage===1?'Pending Review':stage===3?'Revision Requested':'Under Review';
 return {siteName,location:siteName,municipality:place[0].split(', ')[0],province:place[0].split(', ')[1],formattedAddress:`Commercial district, ${place[0]}`,latitude:place[1]+Math.floor(i/10)*0.001,longitude:place[2]+Math.floor(i/10)*0.001,submittedBy:name(i),submittedDate:date(i),createdAt:date(i),status:overallStatus,workflowStatus,deadline:date(i+12),decisionDueDate:date(i+12),openingDate:date(i+180),category:['Roadside','Commercial Center','Community Hub'][i%3],propertyType:['Commercial Unit','Standalone Retail'][i%2],lotArea:180+i%60,floorArea:110+i%35,frontage:8+i%7,parkingSlots:5+i%12,monthlyRent:60000+(i%12)*5000,leaseTerm:'5 years',aiAnalysis:{evaluated:true,score,demographics:score+1,traffic:score-2,competitors:score-3,accessibility:score+2,lease:score-1,property:score},businessProfile:{marketSegment:['Commuters','Families','Office workers'][i%3],nearbyEstablishments:['Market','Transit stop']},recommendation:'Sample commercial viability assessment; verify before any real decision.',risks:i%5===0?'Confirm access and delivery schedule.':'Standard site review pending.',financialAssessment:{projectedInvestment:12000000+(i%10)*500000,annualNetReturn:1800000+(i%7)*200000,monthlyOperatingCost:450000+(i%5)*20000,availableBudget:18000000,hurdleRate:12,evidence:'Synthetic example financial model'},documentCount:0};
},160);
collections.siteApplications=siteApplications;
collections.siteArchives=siteApplications.slice(80).map((record,i)=>({...record,id:id('ARCHIVE',i),sourceApplicationId:record.id,archivedDate:date(i+2),archiveReason:'Sample archive: site planning cycle closed.',status:'Archived'}));
collections.siteDocuments=[];
collections.hrApplicants=rows('APPLICANT',i=>({name:name(i),position:['Store Crew','Cashier','Kitchen Crew','Shift Supervisor'][i%4],branch:places[i%10][0],date:date(i),status:['New Applicant','For Screening','Shortlisted','Interview Scheduled','Interview Completed','Hired','Rejected','Assigned to Training'][i%8],documents:i%3?'Verified':'Pending',interview:i%4?'Not scheduled':date(i+4),batch:i>=80?id('HR-BATCH',i-80):'—',certification:i>=80?'In Training':'Not Started',employeeId:i>=80?id('EMPLOYEE',i-80):undefined,attendance:i>=80?75:undefined,phone:`+63 900 000 ${String(i+1).padStart(4,'0')}`,email:`sample.person${i+1}@example.com`,history:[{event:'Sample application created',date:date(i),note:'Fictional demonstration record.'}]}),160);
collections.hrBatches=rows('HR-BATCH',i=>({name:`${places[i%10][0].split(',')[0]} Training Batch ${Math.floor(i/10)+1}`,trainer:name(i+20),location:places[i%10][0],start:trainingDate(i),end:trainingDate(i+7),capacity:20,assigned:1,status:i<25?'Completed':i<35?'Ongoing':'Upcoming'}));
collections.trainingBatches=collections.hrBatches.map((batch,i)=>({...batch,traineeCount:batch.assigned,periodLabel:`${batch.start}–${batch.end}`,progress:(i%5)*25,notes:[],trainees:[]}));
collections.trainingSessions=rows('SESSION',i=>({name:['Food Safety','Customer Service','Kitchen Operations','Cash Handling'][i%4],batchName:collections.trainingBatches[i].name,scheduleLabel:trainingDate(i+1),sessionDate:trainingDate(i+1),scheduledDate:trainingDate(i+1),status:i<25?'Completed':i<35?'In Progress':'Upcoming',totalTrainees:1,presentCount:i<25?1:0,absentCount:0,attendance:i<25?[{traineeName:collections.hrApplicants[i+80].name,status:'Present'}]:[],roster:[collections.hrApplicants[i+80].name]}));
collections.trainingAssessments=rows('ASSESSMENT',i=>({traineeName:collections.hrApplicants[i+80].name,employeeId:id('EMPLOYEE',i),crewRole:collections.hrApplicants[i+80].position,batchName:collections.trainingBatches[i].name,trainingType:['Food Safety','Customer Service','Kitchen Operations','Cash Handling'][i%4],score:i%10===0?null:72+i%26,result:i%10===0?'Not Assessed':i%5===1?'Reassessment Required':'Passed',status:i%10===0?'Pending':'Completed',remarks:'Fictional assessment result.'}));
collections.trainingCertifications=rows('CERTIFICATION',i=>({employeeId:id('EMPLOYEE',i),traineeName:collections.hrApplicants[i+80].name,batchName:collections.trainingBatches[i].name,assessmentScore:i%10===0?null:72+i%26,crewRole:collections.hrApplicants[i+80].position,certificationStatus:i<25&&i%10!==0&&72+i%26>=80?'Certified':'Pending',deploymentStatus:i<25&&i%10!==0&&72+i%26>=80?'Ready for Deployment':'Not Ready'}));
collections.trainingCoaching=rows('COACHING',i=>({employeeId:id('EMPLOYEE',i),traineeName:collections.hrApplicants[i+80].name,batchName:collections.trainingBatches[i].name,plan:`Practice ${['Food Safety','Customer Service','Kitchen Operations','Cash Handling'][i%4]} module`,dueDate:trainingDate(i+10),status:72+i%26>=80?'Completed':['Assigned','In Progress'][i%2]}));
collections.trainingActivities=rows('TRAINING-ACTIVITY',i=>({action:'Sample training activity',details:`Session ${i+1} reviewed`,role:'Store Trainer'}));
const listeners=new Map();
export function demoRows(collection){return collections[collection]||[];}
export function demoWatch(collection,callback){const list=listeners.get(collection)||new Set();list.add(callback);listeners.set(collection,list);queueMicrotask(()=>callback(demoRows(collection).map(row=>({...row}))));return()=>list.delete(callback);}
export function demoSave(collection,key,changes){const list=demoRows(collection);const index=list.findIndex(row=>row.id===key);if(index>=0)list[index]={...list[index],...changes};else list.unshift({id:key,_demo:true,demoLabel:'Sample data — session only',...changes});for(const callback of listeners.get(collection)||[])callback(list.map(row=>({...row})));return Promise.resolve();}
export function demoCreate(collection,prefix,changes){const key=id(prefix,demoRows(collection).length);return demoSave(collection,key,changes).then(()=>key);}
export const demoLocations=places;

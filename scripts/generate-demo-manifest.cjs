#!/usr/bin/env node
/* Creates clearly labeled synthetic catalog/planning rows for emulator review.
 * No people, vendors, decisions, attendance, incidents or historical activity. */
const fs=require('node:fs');
const path=require('node:path');
const output=path.resolve(process.argv[2]||'/tmp/b2b-demo-manifest.json');
const count=Math.max(1,Math.min(70,Number(process.argv[3]||70)));
const demo=(prefix,index,data)=>({
  id:`DEMO-${prefix}-${String(index).padStart(3,'0')}`,
  _demo:true,demoLabel:'Synthetic planning/catalog demo record',
  ...data
});
const categories=['Facilities','Equipment','Food Safety','Technology','Accessibility','Training'];
const inventory=['POS accessories','Kitchen equipment','Packaging supplies','Cleaning materials','Safety equipment','Smallwares'];
const requirements=[];const tasks=[];const supplies=[];const batches=[];const hrBatches=[];
for(let i=1;i<=count;i++){
  requirements.push(demo('READINESS',i,{requirement:`Demo readiness requirement ${i}`,category:categories[(i-1)%categories.length],owner:'Demo planning team',evidence:'Demo evidence reference',status:'Not Started',mandatory:i%3!==0}));
  tasks.push(demo('TASK',i,{task:`Demo preparation task ${i}`,category:categories[(i-1)%categories.length],owner:'Demo planning team',due:`2027-${String(((i-1)%12)+1).padStart(2,'0')}-15`,priority:['Low','Medium','High'][(i-1)%3],status:'Not Started'}));
  supplies.push(demo('SUPPLY',i,{item:inventory[(i-1)%inventory.length],branch:`Demo branch ${String(((i-1)%12)+1).padStart(2,'0')}`,supplier:'Demo supplier (synthetic)',expected:10+(i%30),received:0,schedule:'Demo schedule',date:`2027-${String(((i-1)%12)+1).padStart(2,'0')}-20`,status:'Scheduled',note:'Synthetic catalog/planning row; not a purchase or shipment.'}));
  batches.push(demo('TRAINING-CATALOG',i,{name:`Demo training module ${i}`,category:categories[(i-1)%categories.length],description:'Synthetic training catalog entry; no employee enrollment or attendance.',status:'Template'}));
  hrBatches.push(demo('HR-BATCH',i,{name:`Demo recruitment planning batch ${i}`,roleCategory:categories[(i-1)%categories.length],status:'Planning Template',description:'Synthetic planning template; contains no applicant or employee data.'}));
}
const collections={storeReadiness:requirements,storeTasks:tasks,supplyDeliveries:supplies,trainingBatches:batches,hrBatches};
fs.writeFileSync(output,JSON.stringify({collections},null,2),{mode:0o600});
console.log(`Wrote ${count} explicitly labeled demo records per collection to ${output}`);
console.log('Collections: '+Object.entries(collections).map(([name,rows])=>`${name}=${rows.length}`).join(', '));

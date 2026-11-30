// Known, unchanged rows from the retired Store Manager demo seeder. These
// signatures are used only to omit verified fixtures from this dashboard;
// no Firestore documents are removed. A business-field edit or unknown field
// makes the record visible again so real work is preserved.
const FIXTURES = {
  storeReadiness: [
    {id:'RDY-001',order:1,requirement:'Equipment installation',category:'Equipment',owner:'Technical Team',mandatory:true,evidence:'Installation report',status:'Complete',remarks:'All major equipment installed and tested.'},
    {id:'RDY-002',order:2,requirement:'POS installation and testing',category:'Systems',owner:'IT Team',mandatory:true,evidence:'Test confirmation',status:'In Progress',remarks:'Terminal installed; final transaction test pending.'},
    {id:'RDY-003',order:3,requirement:'Facility preparation',category:'Facility',owner:'Contractor',mandatory:true,evidence:'Inspection photos',status:'Complete',remarks:'Dining, counter, utilities, and sanitation areas cleared.'},
    {id:'RDY-004',order:4,requirement:'Certified crew assignment',category:'Staffing',owner:'Store Trainer',mandatory:true,evidence:'Certification roster',status:'Complete',remarks:'Required deployment-ready crew have been certified and assigned.'},
    {id:'RDY-005',order:5,requirement:'Initial supply delivery confirmation',category:'Logistics',owner:'Logistics Team',mandatory:false,evidence:'Delivery receipt',status:'Complete',remarks:'Initial supplies delivered and acknowledged.'},
    {id:'RDY-006',order:6,requirement:'Exterior signage installation',category:'Facility',owner:'Contractor',mandatory:false,evidence:'Completion photo',status:'Pending',remarks:'Non-mandatory installation delayed; opening clearance is not blocked.'}
  ],
  storeTasks: [
    {id:'TSK-001',order:1,task:'Complete final POS transaction test',category:'Systems',owner:'IT Team',due:'Today',priority:'High',status:'In Progress'},
    {id:'TSK-002',order:2,task:'Upload certified crew roster',category:'Staffing',owner:'Store Trainer',due:'Today',priority:'High',status:'Complete'},
    {id:'TSK-003',order:3,task:'Install exterior branch signage',category:'Facility',owner:'Contractor',due:'Jul 22',priority:'Medium',status:'Pending'},
    {id:'TSK-004',order:4,task:'Confirm utilities and internet stability',category:'Facility',owner:'Store Manager',due:'Jul 22',priority:'Medium',status:'Complete'},
    {id:'TSK-005',order:5,task:'Prepare opening-day coordination brief',category:'Operations',owner:'Store Manager',due:'Jul 23',priority:'Low',status:'In Progress'}
  ],
  storeIssues: [
    {id:'ISS-001',order:1,title:'POS activation delayed',category:'Systems',owner:'IT Team',priority:'Critical',reported:'Jul 21, 9:10 AM',status:'In Progress',details:'Activation credentials have not yet been released.'},
    {id:'ISS-002',order:2,title:'Exterior signage installation delayed',category:'Facility',owner:'Contractor',priority:'High',reported:'Jul 20, 3:30 PM',status:'Open',details:'Installer rescheduled due to material delivery delay.'},
    {id:'ISS-003',order:3,title:'Air-conditioning test produced abnormal noise',category:'Equipment',owner:'Technical Team',priority:'Medium',reported:'Jul 19, 11:40 AM',status:'Resolved',details:'Loose panel was secured and the unit was retested.'}
  ]
};

const METADATA = new Set(['id','order','seededAt','updatedAt','updatedBy','branchId','branchName']);

export function isUnchangedStoreFixture(collectionName, record) {
  if (!record?.seededAt || record.branchId !== 'BR-001') return false;
  const fixture = FIXTURES[collectionName]?.find(item => item.id === record.id);
  if (!fixture) return false;
  if (Object.keys(record).some(key => !METADATA.has(key) && !(key in fixture))) return false;
  return Object.entries(fixture).every(([key, value]) => JSON.stringify(record[key]) === JSON.stringify(value));
}

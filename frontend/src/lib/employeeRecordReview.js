// Review only stored directory fields; no inference, validation or edits.
export const EMPLOYEE_REVIEW_FIELDS=[
  ['email','Work email'],['department','Department'],['designation','Designation'],
  ['employment_type','Employment type'],['date_of_joining','Joining date'],['location','Location'],
];
export function employeeRecordReview(employees,department=''){
  const scoped=employees.filter(row=>row.is_active===true&&(!department||row.department===department));
  const counts=Object.fromEntries(EMPLOYEE_REVIEW_FIELDS.map(([key])=>[key,0]));
  const incomplete=[];
  for(const employee of scoped){
    const missing=EMPLOYEE_REVIEW_FIELDS.filter(([key])=>employee[key]==null||String(employee[key]).trim()==='').map(([key])=>key);
    if(!missing.length)continue;
    for(const key of missing)counts[key]++;
    incomplete.push({employee,missing});
  }
  incomplete.sort((a,b)=>b.missing.length-a.missing.length||String(a.employee.full_name||'').localeCompare(String(b.employee.full_name||''))||String(a.employee.id).localeCompare(String(b.employee.id)));
  return {total:scoped.length,complete:scoped.length-incomplete.length,counts,incomplete};
}

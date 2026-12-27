// Recorded, self-contained directory inventory. No inferred proficiency or skill equivalence.
const placeholders=new Set(['n/a','none','not recorded','-']);
export function parseRecordedSkills(value){
  const result=new Map();
  for(const part of String(value??'').split(/[,;\r\n]+/u)){
    const label=part.trim().replace(/\s+/gu,' ');
    const key=label.toLocaleLowerCase('en-US');
    if(key&&!placeholders.has(key)&&!result.has(key))result.set(key,label);
  }
  return result;
}

export function skillsInventory(employees,department=''){
  const active=employees.filter(e=>e.is_active===true&&(!department||e.department===department));
  const skills=new Map(),missing=[];
  for(const employee of active){
    const parsed=parseRecordedSkills(employee.skills);
    if(!parsed.size)missing.push(employee);
    for(const [key,label] of parsed){
      if(!skills.has(key))skills.set(key,{key,label,employees:[]});
      skills.get(key).employees.push(employee);
    }
  }
  const rows=[...skills.values()].sort((a,b)=>b.employees.length-a.employees.length||a.key.localeCompare(b.key));
  return {total:active.length,recorded:active.length-missing.length,missing,rows};
}

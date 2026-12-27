import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRecordedSkills,skillsInventory} from '../src/lib/skillsInventory.js';

test('skills retain phrases, punctuation and deduplicate record labels',()=>{
  assert.deepEqual([...parseRecordedSkills(' SQL, sql ; C++; C#; CI/CD\nPeople  Ops; n/a; -; none; not recorded ')],[
    ['sql','SQL'],['c++','C++'],['c#','C#'],['ci/cd','CI/CD'],['people ops','People Ops']
  ]);
  assert.deepEqual([...parseRecordedSkills(null)],[]);
});
test('inventory uses active records, department scope and blank coverage',()=>{
  const employees=[
    {id:1,department:'HR',is_active:true,skills:'Excel, HR, excel'},
    {id:2,department:'IT',is_active:true,skills:'EXCEL; Python'},
    {id:3,department:'HR',is_active:true,skills:'N/A'},
    {id:4,department:'IT',is_active:false,skills:'Rust'},
    {id:5,department:'HR',skills:'Other'}
  ];
  const all=skillsInventory(employees);
  assert.equal(all.total,3);
  assert.equal(all.recorded,2);
  assert.deepEqual(all.missing.map(e=>e.id),[3]);
  assert.deepEqual(all.rows.map(r=>[r.key,r.employees.map(e=>e.id)]),[['excel',[1,2]],['hr',[1]],['python',[2]]]);
  const hr=skillsInventory(employees,'HR');
  assert.equal(hr.total,2);assert.equal(hr.recorded,1);assert.equal(hr.rows.length,2);
  assert.equal(skillsInventory(employees,'Finance').total,0);
});
test('large inventory counts each employee once per normalized label',()=>{
  const employees=Array.from({length:10000},(_,id)=>({id,is_active:true,department:'IT',skills:'SQL, sql; Excel'}));
  const data=skillsInventory(employees);
  assert.equal(data.recorded,10000);
  assert.deepEqual(data.rows.map(r=>r.employees.length),[10000,10000]);
});

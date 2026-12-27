import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeRecordReview} from '../src/lib/employeeRecordReview.js';
const base={email:'synthetic@example.com',department:'Ops',designation:'Analyst',employment_type:'Full-Time',date_of_joining:'2026-01-01',location:'Office',is_active:true};
test('V37 completeness reviews blank fields, active scope and exact department',()=>{
  const employees=[{...base,id:1,full_name:'Complete'},{...base,id:2,full_name:'Missing',email:' ',location:null},{...base,id:3,full_name:'Other',department:'HR',designation:''},{...base,id:4,full_name:'Inactive',is_active:false,email:null}];
  const result=employeeRecordReview(employees);
  assert.equal(result.total,3);assert.equal(result.complete,1);
  assert.deepEqual(result.incomplete.map(r=>[r.employee.id,r.missing]),[[2,['email','location']],[3,['designation']]]);
  assert.equal(result.counts.email,1);assert.equal(result.counts.location,1);assert.equal(result.counts.designation,1);
  assert.equal(employeeRecordReview(employees,'Ops').total,2);
  assert.deepEqual(employeeRecordReview(employees,'HR').incomplete.map(r=>r.employee.id),[3]);
  assert.equal(employeeRecordReview(employees,'Other').total,0);
});

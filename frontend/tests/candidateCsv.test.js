import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCandidateCsv} from '../src/lib/candidateCsv.js';
test('V38 CSV supports BOM, case-insensitive headers, commas, escaped quotes and newlines',()=>{
  const data='\uFEFFFULL_NAME,email,role,department,notes,extra\r\n"Example, Test",x@example.com,Analyst,Ops,"Said ""yes""\nSecond line",ignored\r\n';
  const result=parseCandidateCsv(data);
  assert.deepEqual(result.records,[{full_name:'Example, Test',email:'x@example.com',role:'Analyst',department:'Ops',notes:'Said "yes"\nSecond line',extra:'ignored'}]);
  assert.deepEqual(result.ignored,['extra']);
});
test('V38 CSV rejects malformed structure before preview',()=>{
  assert.throws(()=>parseCandidateCsv('full_name,email,role\nA,a@example.com,Analyst'),/missing required columns: department/);
  assert.throws(()=>parseCandidateCsv('full_name,email,email,role,department\nA,a@example.com,b@example.com,Analyst,Ops'),/duplicate column/);
  assert.throws(()=>parseCandidateCsv('full_name,email,role,department\nA,a@example.com,Analyst'),/expected 4/);
  assert.throws(()=>parseCandidateCsv('full_name,email,role,department\n"A"x,a@example.com,Analyst,Ops'),/Unexpected text/);
  assert.throws(()=>parseCandidateCsv('full_name,email,role,department\n"A,a@example.com,Analyst,Ops'),/unclosed quoted field/);
  assert.throws(()=>parseCandidateCsv('full_name,email,role,department\n'+Array(501).fill('A,a@example.com,Analyst,Ops').join('\n')),/Maximum 500/);
});

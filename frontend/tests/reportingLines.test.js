import test from 'node:test';
import assert from 'node:assert/strict';
import {reportingLineReview,managerReferenceReview} from '../src/lib/reportingLines.js';
const employee=(id,name,manager='',active=true)=>({id,employee_id:'E'+id,full_name:name,email:'e'+id+'@example.com',manager,is_active:active});
test('V22 exact manager resolution distinguishes blank, unknown, duplicate, inactive and self references',()=>{
  const rows=[employee(1,'Lead'),employee(2,'Report',' e1@EXAMPLE.com '),employee(3,'Missing','Unknown'),employee(4,'Duplicate'),employee(5,'Duplicate'),employee(6,'Ambiguous','Duplicate'),employee(7,'Former','',false),employee(8,'Inactive link','E7'),employee(9,'Own','E9'),employee(10,'Self downstream','E9')];
  const data=reportingLineReview(rows);
  assert.deepEqual(data.rows.map(row=>row.state),['missing','linked','unresolved','missing','missing','ambiguous','inactive','self','cycle_path']);
  assert.equal(data.rows[1].manager.id,1);
  assert.equal(data.rows[5].manager,null);
  assert.equal(data.rows[5].matchCount,2);
  assert.equal(data.counts.linked,1);
  assert.equal(Object.values(data.counts).reduce((a,b)=>a+b,0),9);
  assert.equal(rows[1].manager,' e1@EXAMPLE.com ');
});
test('V22 reports cycle members and downstream paths independent of record order',()=>{
  const rows=[employee(1,'A','E2'),employee(2,'B','E1'),employee(3,'C','E1'),employee(4,'D','E3'),employee(5,'Top'),employee(6,'Normal','E5')];
  for(const input of [rows,[...rows].reverse()]){
    const data=reportingLineReview(input);
    assert.deepEqual(Object.fromEntries(data.rows.map(row=>[row.employee.id,row.state])),{1:'cycle',2:'cycle',3:'cycle_path',4:'cycle_path',5:'missing',6:'linked'});
  }
});
test('V22 large chains avoid recursion and do not infer missing manager identities',()=>{
  const rows=Array.from({length:10000},(_,i)=>employee(i+1,'Person '+i,i===9999?'External manager':'E'+(i+2)));
  const data=reportingLineReview(rows);
  assert.equal(data.counts.linked,9999);
  assert.equal(data.counts.unresolved,1);
  assert.equal(data.counts.cycle,0);
  assert.equal(reportingLineReview([]).rows.length,0);
});

test('V46 manager suggestions use uniquely identifiable active employee IDs',()=>{
  const rows=[employee(1,'Duplicate'),employee(2,'Duplicate'),employee(3,'Duplicate','',false),employee(4,'E1')];
  const result=managerReferenceReview(rows,'Duplicate',null);
  assert.equal(result.state,'ambiguous');
  assert.deepEqual(result.suggestions.map(row=>row.employee_id),['E2']);
  assert.equal(managerReferenceReview(rows,'E2',2).state,'self');
  assert.equal(managerReferenceReview(rows,'E2',2).suggestions.length,0);
  assert.equal(managerReferenceReview(rows,'E3',null).state,'inactive');
  assert.equal(managerReferenceReview(rows,'external@example.com',null).state,'unresolved');
  assert.equal(rows[0].manager,'');
});

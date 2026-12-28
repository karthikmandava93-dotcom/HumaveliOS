import test from 'node:test';
import assert from 'node:assert/strict';
import { activePlanningBaseline, projectHeadcount } from '../src/lib/workforcePlanning.js';

const base = {baseline:10, months:3, hires:'2', exits:'1', target:'15'};
test('baseline uses exact API active counts and permits true zero only in authorized roles', () => {
  for (const role of ['hr','admin','manager']) assert.equal(activePlanningBaseline({total_employees:12,active_employees:10},role),10);
  assert.equal(activePlanningBaseline({total_employees:0,active_employees:0},'hr'),0);
  assert.equal(activePlanningBaseline({total_employees:12,active_rate:80},'hr'),null);
  assert.equal(activePlanningBaseline({total_employees:12,active_employees:13},'hr'),null);
  assert.equal(activePlanningBaseline({total_employees:12,active_employees:10},'employee'),null);
});
test('monthly scenario advances correctly and shows target difference', () => {
  const result = projectHeadcount(base);
  assert.equal(result.error,'');
  assert.deepEqual(result.rows.map(row=>[row.opening,row.closing]),[[10,11],[11,12],[12,13]]);
  assert.equal(result.ending,13);
  assert.equal(result.netChange,3);
  assert.equal(result.totalHires,6);
  assert.equal(result.totalExits,3);
  assert.equal(result.targetDifference,-2);
});
test('zero headcount and zero target are valid, empty target remains optional', () => {
  const zero = projectHeadcount({...base,baseline:0,hires:'0',exits:'0',target:'0'});
  assert.equal(zero.ending,0);
  assert.equal(zero.targetDifference,0);
  assert.equal(projectHeadcount({...base,target:''}).targetDifference,null);
});
test('invalid input and impossible future exits return no partial projection', () => {
  for (const patch of [{hires:''},{hires:'1.5'},{hires:'-1'},{hires:'1e3'},{exits:'1000001'},{months:4},{target:'-1'},{baseline:null}]) {
    const result=projectHeadcount({...base,...patch});
    assert.ok(result.error);
    assert.deepEqual(result.rows,[]);
  }
  const result=projectHeadcount({...base,baseline:3,hires:'0',exits:'2'});
  assert.match(result.error,/Month 2/);
  assert.deepEqual(result.rows,[]);
});
test('twelve-month horizon and positive target gap preserve exact totals', () => {
  const result=projectHeadcount({...base,months:12,hires:'3',exits:'1',target:'30'});
  assert.equal(result.rows.length,12);
  assert.equal(result.ending,34);
  assert.equal(result.targetDifference,4);
  assert.equal(result.totalHires,36);
});

test('verified planning baseline excludes marked-active future starts and rejects inconsistent values',()=>{
  assert.equal(activePlanningBaseline({total_employees:5,active_employees:2,planning_active_headcount:1},'hr'),1);
  assert.equal(activePlanningBaseline({total_employees:5,active_employees:2,planning_active_headcount:3},'hr'),null);
  assert.equal(activePlanningBaseline({total_employees:5,active_employees:2,planning_active_headcount:null},'hr'),null);
});

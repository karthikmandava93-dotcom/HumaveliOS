import { test, expect } from '@playwright/test';
const base = 'http://127.0.0.1:5173';
const period = {transitions:1,resolutions:1,reopenings:0,mean_action_hours:24,duration_samples:1};
async function loginFixture(page,role) {
  await page.route('**/api/**', async route=>{
    const path = new URL(route.request().url()).pathname;
    const payload = path.endsWith('/auth/me') ? {email:role+'@example.com',role,sub:'1'} :
      path.endsWith('/people-friction/workspace') ? {manual:[]} :
      path.endsWith('/people-friction') ? {generated_at:'2026-12-12T00:00:00Z',summary:{active_findings:2,critical_findings:1,high_priority:0,overdue_actions:0},available_owners:[{value:'hr@example.com'}],findings:[{id:'goal:1',title:'Synthetic goal follow-up',subject_name:'Synthetic employee',department:'Operations',elapsed_days:45,category:'performance_followup',priority:{level:'Critical',score:90,evidence_coverage:100,factors:[{key:'urgency',value:90,weight:100}],explanations:{urgency:'Synthetic evidence'}},action:{status:'open'},evidence:'Recorded overdue goal',recommended_action:'Review goal',intervention:{steps:['Review blocker'],suggested_role:'HR',target_business_days:2}},{id:'goal:2',title:'Synthetic secondary finding',subject_name:'Another employee',department:'Finance',elapsed_days:10,category:'performance_followup',priority:{level:'Low',score:20,evidence_coverage:0,factors:[]},action:{status:'open'},evidence:'Secondary evidence',recommended_action:'Review'}]} :
      path.endsWith('/impact') ? {generated_at:'2026-12-12',measured:{active:1,marked_resolved:1,recorded_events:3,resolution_share:50},previous:period,recent:period,departments:[{department:'Operations',active:1,critical:1,resolved:1,findings:2}],limitations:['Synthetic fixture']} :
      path.endsWith('/action-centre') ? {as_of:'2026-12-12',summary:{active:1,unassigned:1,overdue:0,due_soon:0,escalations:1},briefing:['Synthetic briefing'],actions:[{id:'onboarding_task:1',title:'Synthetic provisioning',priority:{level:'Critical',score:90},department:'Operations',action:{status:'open'},deadline:'unscheduled',escalation_required:true,escalation_reason:'Owner missing',intervention:{suggested_role:'Coordinator',steps:['Review blocker']}}]} : {};
    await route.fulfill({json:payload});
  });
}
for(const width of [375,768,1440]){
  test('HR workspace responsive '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.goto(base+'/app/action-centre');
    await expect(page.getByRole('heading',{name:'HR Action Centre'})).toBeVisible();
    await page.getByRole('button',{name:'Review action'}).click();
    await expect(page.getByRole('button',{name:'Confirm and save'})).toBeVisible();
    await page.getByLabel('Confirmed owner').fill('Synthetic coordinator');
    await page.getByRole('button',{name:'Confirm and save'}).click();
    await expect(page.getByText('Reviewed action saved.')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    await page.goto(base+'/app/impact');
    await expect(page.getByRole('heading',{name:'Business Impact'})).toBeVisible();
    await expect(page.getByText('Synthetic fixture')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('employee direct access denied',async({page})=>{
  await loginFixture(page,'employee');
  for(const path of ['action-centre','impact','friction-radar']){
    await page.goto(base+'/app/'+path);
    await expect(page.getByRole('heading',{name:'Access restricted'})).toBeVisible();
  }
});

for (const width of [375, 1440]) {
  test('Friction Radar investigation and filtering '+width, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.goto(base+'/app/friction-radar');
    await expect(page.getByRole('heading',{name:'Friction Radar',exact:true})).toBeVisible();
    await expect(page.getByText('2 of 2 findings')).toBeVisible();
    await page.getByLabel('Search signals').fill('Secondary evidence');
    await expect(page.getByText('1 of 2 findings')).toBeVisible();
    await expect(page.getByRole('heading',{name:'Synthetic secondary finding'})).toBeVisible();
    await page.getByRole('button',{name:'Clear filters'}).click();
    await page.getByLabel('Sort findings').selectOption('priority');
    await page.getByRole('button',{name:'Synthetic goal follow-up'}).click();
    await expect(page.getByRole('heading',{name:'Synthetic goal follow-up'})).toBeVisible();
    await expect(page.getByText('Recorded overdue goal')).toBeVisible();
    await page.getByLabel('Owner',{exact:true}).selectOption('hr@example.com');
    await page.getByRole('button',{name:'Confirm & Save Action'}).click();
    await expect(page.getByText('Action saved.')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

test('Friction Radar handles legacy API severity and active counts', async ({page}) => {
  await loginFixture(page,'hr');
  await page.route('**/api/people-friction?**', route => route.fulfill({json:{
    generated_at:'2026-12-12T00:00:00Z',
    summary:{total_findings:2,critical_findings:2,high_priority:0,overdue_actions:0},
    available_owners:[],
    findings:[
      {id:'goal:legacy',title:'Legacy open finding',subject_name:'Synthetic employee',category:'performance_followup',severity:'Critical',elapsed_days:20,evidence:'Recorded overdue goal',recommended_action:'Review',action:{status:'open'}},
      {id:'goal:resolved',title:'Legacy resolved finding',subject_name:'Synthetic employee',category:'performance_followup',severity:'Critical',elapsed_days:30,evidence:'Recorded resolved goal',recommended_action:'Review',action:{status:'resolved'}}
    ]
  }}));
  await page.route('**/api/people-friction/workspace', route=>route.fulfill({status:404,json:{detail:'Not Found'}}));
  await page.goto(base+'/app/friction-radar');
  await expect(page.locator('.radar-kpis .kpi-tile-value')).toHaveText(['1','1','0','0']);
  await expect(page.getByText('Priority scoring unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('Manual signal reporting is unavailable on the connected API version.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Create manual signal'})).toHaveCount(0);
  await page.getByLabel('Filter by priority').selectOption('Critical');
  await expect(page.getByText('2 of 2 findings')).toBeVisible();
  await page.getByLabel('Filter by status').selectOption('open');
  await expect(page.getByText('1 of 2 findings')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Legacy open finding'})).toBeVisible();
});

test('Friction Radar queue and investigation use independent surfaces', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await loginFixture(page,'hr');
  await page.goto(base+'/app/friction-radar');
  const queue = page.locator('.radar-queue-pane');
  const detail = page.locator('.radar-detail-pane');
  await expect(queue).toBeVisible();
  await expect(detail).toBeVisible();
  await expect(page.locator('.radar-workbench')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(queue).toHaveCSS('border-top-width','1px');
  await expect(detail).toHaveCSS('border-top-width','1px');
  expect((await queue.boundingBox()).height).toBeLessThan((await detail.boundingBox()).height);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

const employeeFixture = Array.from({length:14},(_,i)=>({id:i+1,employee_id:'SYN-'+String(i+1).padStart(3,'0'),full_name:'Synthetic employee '+String(i+1).padStart(2,'0'),email:'synthetic-'+i+'@example.com',department:i===0?'Finance':'Operations',designation:'Analyst',employment_type:'Full-Time',date_of_joining:'2026-01-01',location:'Remote',manager:'Synthetic manager',status:i===13?'Inactive':'Active',is_active:i!==13,skills:'Reporting'}));
for(const width of [375,1440]){
  test('Employees 360 directory and profile '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.route('**/api/employees/search',route=>route.fulfill({json:employeeFixture}));
    await page.goto(base+'/app/employees');
    await expect(page.getByRole('heading',{name:'Employees 360',exact:true})).toBeVisible();
    await expect(page.locator('.emp-kpis .kpi-tile-value')).toHaveText(['14','13','1','2']);
    await expect(page.getByText('1–12 of 14 employees')).toBeVisible();
    await page.getByRole('button',{name:'Next employee page'}).click();
    await expect(page.getByText('13–14 of 14 employees')).toBeVisible();
    await page.getByLabel('Filter employees by department').selectOption('Finance');
    await expect(page.getByText('1–1 of 1 employees · 14 in directory')).toBeVisible();
    await page.getByRole('button',{name:'View profile for Synthetic employee 01 (SYN-001)',exact:true}).click();
    const profile=page.getByRole('dialog',{name:'Synthetic employee 01'});
    await expect(profile).toBeVisible();
    await expect(profile.getByText('Reporting',{exact:true})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(profile).toHaveCount(0);
    await page.getByRole('button',{name:'Clear filters'}).click();
    await page.getByLabel('Search employees').fill('SYN-014');
    await expect(page.getByText('1–1 of 1 employees · 14 in directory')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('Employees 360 manager directory is read-only',async({page})=>{
  await loginFixture(page,'manager');
  await page.route('**/api/employees/search',route=>route.fulfill({json:employeeFixture.slice(0,1)}));
  await page.goto(base+'/app/employees');
  await expect(page.getByRole('heading',{name:'My Team',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Add Employee'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Archive Synthetic employee 01'})).toHaveCount(0);
  await page.getByRole('button',{name:'View profile for Synthetic employee 01 (SYN-001)',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button',{name:'Edit employee',exact:true})).toHaveCount(0);
});

for (const width of [375,768,1100,1440,1920]) {
  test('Employees 360 filter labels and compact rows '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.route('**/api/employees/search',route=>route.fulfill({json:employeeFixture}));
    await page.goto(base+'/app/employees');
    await expect(page.getByRole('heading',{name:'Employees 360',exact:true})).toBeVisible();
    await expect(page.getByText('1–12 of 14 employees')).toBeVisible();
    await expect(page.getByLabel('Search employees')).toHaveAttribute('placeholder','Search employees...');
    const sizes=await page.locator('.emp-filters select').evaluateAll(nodes=>nodes.map(node=>{
      const style=getComputedStyle(node);
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d');
      ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
      const label=node.selectedOptions[0].textContent;
      const needed=ctx.measureText(label).width+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+parseFloat(style.borderLeftWidth)+parseFloat(style.borderRightWidth);
      return {label,actual:node.getBoundingClientRect().width,needed};
    }));
    for (const size of sizes) expect(size.actual,size.label).toBeGreaterThanOrEqual(size.needed);
    const cell=page.locator('.emp-table tbody td').first();
    await expect(cell).toHaveCSS('padding-top','10px');
    await expect(cell).toHaveCSS('padding-bottom','10px');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

const onboardingFixture=[{id:1,employee_id:1,employee_name:'Synthetic new joiner',role_title:'Analyst',department:'Operations',mentor_name:'Synthetic mentor',experience_level:'Junior',status:'In Progress',progress:50,ai_summary:'Rule-based fixture',target_date_30:'2026-01-31',target_date_60:'2026-03-02',target_date_90:'2026-04-01',tasks:[{id:101,phase:'day_30',title:'Complete orientation',category:'General',due_day:7,is_completed:true},{id:102,phase:'day_60',title:'Review milestones',category:'General',due_day:60,is_completed:false}]}];
for(const width of [375,768,1440]){
  test('Onboarding V5 milestones '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.route('**/api/onboarding',route=>route.fulfill({json:onboardingFixture}));
    await page.route('**/api/employees/search',route=>route.fulfill({json:employeeFixture.slice(0,2)}));
    await page.goto(base+'/app/onboarding');
    await expect(page.getByRole('heading',{name:'30-60-90 Day Onboarding'})).toBeVisible();
    await expect(page.locator('.ob-kpis .kpi-tile-value')).toHaveText(['1','1','0','1 / 2']);
    await expect(page.getByRole('heading',{name:'Days 1–30 · Foundation'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Days 61–90 · Ownership'})).toBeVisible();
    await page.getByLabel('Filter onboarding tasks').selectOption('pending');
    await expect(page.getByText('Complete orientation',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Review milestones',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Create onboarding plan'}).click();
    const dialog=page.getByRole('dialog',{name:'Generate onboarding plan'});
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('select').first().locator('option')).toHaveCount(1);
    await expect(dialog.locator('select').first()).toHaveValue('2');
    await dialog.getByRole('button',{name:'Cancel'}).click();
    await page.getByLabel('Search onboarding plans').fill('missing');
    await expect(page.getByText('No matching plans')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('Onboarding V5 employee retains own-task completion but no management controls',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/onboarding',route=>route.fulfill({json:onboardingFixture}));
  await page.goto(base+'/app/onboarding');
  await expect(page.getByRole('heading',{name:'My onboarding plan'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Create onboarding plan'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Remove Review milestones'})).toHaveCount(0);
  await expect(page.getByRole('checkbox',{name:/Review milestones/})).toBeEnabled();
});

for (const width of [375, 1440]) {
  test('Recruitment V6 candidate views and archive '+width, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    let archived=false;
    const candidate={id:1,candidate_id:'SYN-ATS-1',full_name:'Synthetic candidate',email:'candidate@example.com',role:'Analyst',department:'Operations',source:'Direct',stage:'Applied',applied_date:'2026-12-01',updated_at:'2026-12-01T00:00:00',notes:'Synthetic notes'};
    await page.route('**/api/candidates**', async route=>{
      const url=new URL(route.request().url());
      const method=route.request().method();
      if(method==='DELETE') archived=true;
      if(method==='POST' && url.pathname.endsWith('/restore')) archived=false;
      if(method==='PATCH') candidate.stage=url.searchParams.get('stage');
      await route.fulfill({json:method==='GET' ? (archived===(url.searchParams.get('archived')==='true') ? [candidate] : []) : candidate});
    });
    await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:1,open_pipeline:1,hired_candidates:0,hire_conversion_rate:0,stage_breakdown:{Applied:1}}}));
    await page.goto(base+'/app/recruitment');
    await expect(page.getByRole('heading',{name:'Recruitment & ATS'})).toBeVisible();
    await page.getByRole('button',{name:'Pipeline',exact:true}).click();
    await page.getByRole('button',{name:'Synthetic candidate',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'Candidate 360'})).toBeVisible();
    await expect(page.getByText('Synthetic notes')).toBeVisible();
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'Table',exact:true}).click();
    page.once('dialog',d=>d.accept());
    await page.getByTitle('Archive',{exact:true}).click();
    await expect(page.getByText('No candidates recorded')).toBeVisible();
    await page.getByRole('button',{name:'Archived candidates'}).click();
    await page.getByRole('button',{name:'Restore',exact:true}).click();
    await expect(page.getByText('No candidates recorded')).toBeVisible();
    await page.getByRole('button',{name:'Show active'}).click();
    await expect(page.getByRole('button',{name:'Synthetic candidate',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('Recruitment V6 direct manager access denied',async({page})=>{
  await loginFixture(page,'manager');
  await page.goto(base+'/app/recruitment');
  await expect(page.getByRole('heading',{name:'Access restricted'})).toBeVisible();
});


const v71Goal={id:701,employee_id:1,employee_name:'Synthetic employee with a long name',employee_code:'SYN-EMP-00001',title:'Synthetic performance goal',description:'Synthetic goal description',category:'Operations',cycle:'2026',priority:'High',status:'Not Started',progress:100,created_at:'2026-11-20T00:00:00',updated_at:'2026-11-21T00:00:00',due_date:'2026-01-01T00:00:00'};
async function goalsFixture(page,role) {
  await loginFixture(page,role);
  await page.route('**/api/goals**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    const payload=path.endsWith('/summary')?{total_goals:1,in_progress_goals:0,under_review_goals:0,completed_goals:0,average_progress:100,overdue_goals:1}:path.endsWith('/intelligence')?{departments:[{department:'Operations',total:1,completed:0,overdue:1,due_soon:0,average_progress:100}]}:path.endsWith('/alignment')?{objectives:[],key_results:[]}:path.endsWith('/history')?[]:[v71Goal];
    return route.fulfill({json:payload});
  });
  await page.route('**/api/employees/search',route=>route.fulfill({json:employeeFixture.slice(0,1)}));
}
for(const width of [375,768,1100,1440,1920]){
  test('Performance V7.1 responsive portfolio and Goal 360 '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await goalsFixture(page,'hr');
    await page.goto(base+'/app/goals');
    await expect(page.getByRole('heading',{name:'Performance & Goals',exact:true})).toBeVisible();
    await expect(page.locator('.goals-kpis .app-kpi-card')).toHaveCount(5);
    const cards=await page.locator('.goals-kpis .app-kpi-card').evaluateAll(nodes=>nodes.map(n=>({top:n.getBoundingClientRect().top,left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right})));
    if(width>=1100) expect(new Set(cards.map(c=>Math.round(c.top))).size).toBe(1);
    expect(cards.every(c=>c.left>=0&&c.right<=width+1)).toBeTruthy();
    await expect(page.getByText('1 goal record have inconsistent status and progress.',{exact:false})).toBeVisible();
    await expect(page.getByRole('button',{name:'Synthetic performance goal',exact:true})).toBeVisible();
    expect(await page.locator('.goals-portfolio').evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBeTruthy();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    await expect(page.getByRole('button',{name:'Archive Synthetic performance goal',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Synthetic performance goal',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Goal details'});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('GOAL 360',{exact:true})).toBeVisible();
    await expect(dialog.getByText('Status and progress differ. Review before saving.')).toBeVisible();
    await expect(dialog.getByRole('button',{name:'Save Status'})).toBeVisible();
    const rect=await dialog.boundingBox();
    expect(rect.x>=0&&rect.x+rect.width<=width+1).toBeTruthy();
    await dialog.getByRole('button',{name:'Close goal details'}).click();
    await page.getByRole('button',{name:'Alignment',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Objective alignment'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Create objective'})).toBeVisible();
  });
}
for(const role of ['employee','manager','admin']){
  test('Performance V7.1 role controls '+role,async({page})=>{
    await goalsFixture(page,role);
    await page.goto(base+'/app/goals');
    await expect(page.getByRole('button',{name:'Synthetic performance goal',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'New Goal',exact:true})).toHaveCount(role==='employee'?0:1);
    await expect(page.getByRole('button',{name:'Archive Synthetic performance goal',exact:true})).toHaveCount(role==='employee'?0:1);
    await page.getByRole('button',{name:'Synthetic performance goal',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Goal details'});
    await expect(dialog.getByRole('button',{name:'Save Status'})).toHaveCount(role==='admin'?1:0);
    await dialog.getByRole('button',{name:'Close goal details'}).click();
    await page.getByRole('button',{name:'Alignment',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Objective alignment'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Create objective'})).toHaveCount(role==='admin'?1:0);
  });
}


for(const width of [375,768,1100,1440,1920]){
  test('HR Operations foundation '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'employee');
    let rows=[];
    await page.route('**/api/hr-operations/**',async route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(route.request().method()==='POST'){
        rows=[{id:1,...route.request().postDataJSON(),status:'Submitted',version:1}];
        return route.fulfill({status:201,json:rows[0]});
      }
      return route.fulfill({json:path.endsWith('/summary')?{total:rows.length,by_status:{Submitted:rows.length},scope:'own'}:path.endsWith('/requests')?rows:{...rows[0],events:[{version:1,status:'Submitted',created_at:'2026-12-15T00:00:00Z'}]}});
    });
    await page.goto(base+'/app/hr-operations');
    await expect(page.getByRole('heading',{name:'HR Operations',exact:true})).toBeVisible();
    await expect(page.getByText('No requests in your scope.')).toBeVisible();
    await page.getByLabel('Title',{exact:true}).fill('Synthetic operations request');
    await page.getByLabel('Description',{exact:true}).fill('Synthetic request body');
    await page.getByRole('button',{name:'Submit request'}).click();
    await page.getByRole('button',{name:/Synthetic operations request/}).click();
    await expect(page.getByRole('region',{name:'Request details'})).toBeVisible();
    await expect(page.getByText('Synthetic request body')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

test('V10.3 HR assignment, resolution and confidential comment controls',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await loginFixture(page,'hr');
  let row={id:81,title:'Synthetic helpdesk case',description:'Synthetic details',category:'Documentation',priority:'High',status:'Submitted',version:1,assigned_to:null,sla:{state:'due_soon',due_at:'2026-12-16T00:00:00Z',escalation_required:true}};
  let notes=[];
  await page.route('**/api/hr-operations/**',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(p.endsWith('/summary'))return route.fulfill({json:{total:1,by_status:{[row.status]:1},scope:'all'}});
    if(p.endsWith('/intelligence'))return route.fulfill({json:{counts:{active:1,unassigned:1,breached:0,due_soon:1,escalations:1}}});
    if(p.endsWith('/assignees'))return route.fulfill({json:[{id:5,email:'synthetic-hr@example.com'}]});
    if(p.endsWith('/comments')){
      if(req.method()==='POST'){notes.unshift({id:notes.length+1,...req.postDataJSON(),mine:true});row.version++;return route.fulfill({status:201,json:{version:row.version}})}
      return route.fulfill({json:notes});
    }
    if(p.endsWith('/requests'))return route.fulfill({json:url.searchParams.get('search')==='absent'?[]:[row]});
    if(req.method()==='PATCH'){row={...row,...req.postDataJSON(),version:row.version+1};return route.fulfill({json:row})}
    return route.fulfill({json:{...row,events:[{version:row.version,status:row.status,created_at:'2026-12-15T00:00:00Z'}]}});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:/Synthetic helpdesk case/}).click();
  const panel=page.getByRole('region',{name:'Request details'});
  await panel.getByLabel('Assign to HR').selectOption('5');
  await panel.getByRole('button',{name:'Assign request'}).click();
  await panel.getByRole('button',{name:'In Progress',exact:true}).click();
  await panel.getByLabel('Comment',{exact:true}).fill('Synthetic HR note');
  await panel.getByLabel('Visibility').selectOption('internal');
  await panel.getByRole('button',{name:'Post comment'}).click();
  await expect(panel.getByText('Synthetic HR note')).toBeVisible();
  await panel.getByRole('button',{name:'Resolved',exact:true}).click();
  await panel.getByRole('button',{name:'Closed',exact:true}).click();
  await expect(panel.getByRole('button',{name:'Post comment'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Close details'}).click();
  await page.getByLabel('Search requests').fill('absent');
  await page.getByRole('button',{name:'Apply filters'}).click();
  await expect(page.getByText('No requests in your scope.')).toBeVisible();
});

for(const width of [375,1440]){
  test('V10.4 employee scoped document centre '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'employee');
    await page.route('**/api/hr-operations/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:p.endsWith('/intelligence')?{counts:{active:0,unassigned:0,breached:0,due_soon:0,escalations:0}}:[]});
    });
    const doc={id:92,title:'Experience Certificate',employee_id:1,status:'Issued',version:2,template_id:1};
    await page.route('**/api/hr-documents**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/92')?{...doc,versions:[{version:2,sha256:'a'.repeat(64)}],events:[]}:[doc]});
    });
    await page.goto(base+'/app/hr-operations');
    await page.getByRole('button',{name:'Document Centre',exact:true}).click();
    const panel=page.getByRole('region',{name:'Document Centre'});
    await panel.getByRole('button',{name:/Experience Certificate/}).click();
    await expect(panel.getByRole('button',{name:'Download PDF',exact:true})).toBeVisible();
    await expect(panel.getByRole('button',{name:'Approve and issue'})).toHaveCount(0);
    await expect(panel.getByRole('heading',{name:'Template library'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

for(const width of [375,1440]){
  test('V10.5 assigned task decision '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'employee');
    await page.route('**/api/hr-operations/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:p.endsWith('/intelligence')?{counts:{active:0,unassigned:0,breached:0,due_soon:0,escalations:0}}:[]});
    });
    let row={id:97,title:'Synthetic assigned task',description:'Synthetic work',kind:'Task',priority:'High',status:'Pending',owner_id:1,version:1,step_count:0,due_at:'2026-12-31T00:00:00Z',timing:'on_track',blocked:false,actions:['Start'],events:[]};
    await page.route('**/api/hr-work/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      if(p.endsWith('/summary'))return route.fulfill({json:{active:1,my_inbox:1,overdue:0,due_soon:0,blocked:0}});
      if(p.endsWith('/decision')){
        const a=route.request().postDataJSON();
        row={...row,status:a.action==='Start'?'In Progress':'Completed',version:row.version+1,actions:a.action==='Start'?['Complete']:[]};
        return route.fulfill({json:row});
      }
      return route.fulfill({json:p.endsWith('/97')?row:[row]});
    });
    await page.goto(base+'/app/hr-operations');
    await page.getByRole('button',{name:'Approvals & Tasks',exact:true}).click();
    const panel=page.getByRole('region',{name:'Approvals and Tasks'});
    await panel.getByRole('button',{name:/Synthetic assigned task/}).click();
    const detail=page.getByRole('region',{name:'Work item details'});
    await detail.getByLabel('Decision reason').fill('Starting synthetic work');
    await detail.getByRole('button',{name:'Confirm decision'}).click();
    await expect(detail).toHaveCount(0);
    await panel.getByRole('button',{name:/Synthetic assigned task/}).click();
    await detail.getByLabel('Decision reason').fill('Completed synthetic work');
    await detail.getByRole('button',{name:'Confirm decision'}).click();
    await expect(panel.getByRole('button',{name:/Synthetic assigned task.*Completed/})).toBeVisible();
    await expect(panel.getByRole('heading',{name:'Approval workflow library'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

for(const width of [375,1440]){
  test('V10.6 employee offboarding scope '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'employee');
    await page.route('**/api/hr-operations/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:p.endsWith('/intelligence')?{counts:{active:0,unassigned:0,breached:0,due_soon:0,escalations:0}}:[]});
    });
    let row={id:98,employee_id:1,status:'Open',version:1,notice_date:'2026-12-01',last_day:'2026-12-31',notice_days:30,days_remaining:16,clearances:[{id:1,category:'Asset return',department:'Administration',status:'Pending',can_confirm:false}]};
    await page.route('**/api/hr-offboarding/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      if(p.endsWith('/feedback')){row={...row,version:row.version+1};return route.fulfill({json:{version:row.version}})}
      return route.fulfill({json:p.endsWith('/98')?row:[row]});
    });
    await page.goto(base+'/app/hr-operations');
    await page.getByRole('button',{name:'Offboarding',exact:true}).click();
    const panel=page.getByRole('region',{name:'Offboarding workspace'});
    await panel.getByRole('button',{name:/Exit case #98/}).click();
    const detail=page.getByRole('region',{name:'Exit case details'});
    await expect(detail.getByText('Asset return',{exact:true})).toBeVisible();
    await detail.getByLabel('Exit feedback').fill('Synthetic feedback');
    await detail.getByRole('button',{name:'Record feedback'}).click();
    await expect(detail.getByLabel('Exit feedback')).toHaveValue('');
    await expect(detail.getByRole('button',{name:'Approve exit completion'})).toHaveCount(0);
    await expect(panel.getByRole('heading',{name:'New separation case'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

for(const width of [375,1440]){
  test('V10.7 scoped measured intelligence '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'employee');
    await page.route('**/api/hr-operations/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:p.endsWith('/intelligence')?{counts:{active:0,unassigned:0,breached:0,due_soon:0,escalations:0}}:[]});
    });
    await page.route('**/api/hr-operations-intelligence?**',async route=>{
      const days=Number(new URL(route.request().url()).searchParams.get('days'));
      return route.fulfill({json:{as_of:'2026-12-15T12:00:00Z',period_days:days,scope:'authorized_records',helpdesk:{active:1,overdue:0,due_soon:1,unassigned:0,sla_percent:null,within_sla:0,first_resolutions:0,resolution:{mean_hours:null,samples:0}},work:{active:1,pending_approvals:0,blocked:0,overdue:0,due_soon:1,approval_turnaround:{mean_hours:null,samples:0}},documents:{issued:1,drafts:null,revoked:null},offboarding:{active:0,ready:0,not_ready:0,awaiting_review:0,last_day_reached_not_ready:0},recommendations:[],departments:[],owners:[],limitations:['Synthetic measurement definitions']}})
    });
    await page.goto(base+'/app/hr-operations');
    await page.getByRole('button',{name:'Operations Intelligence',exact:true}).click();
    const panel=page.getByRole('region',{name:'Operations Intelligence'});
    await expect(panel.getByText('Authorized records only',{exact:false})).toBeVisible();
    await expect(panel.getByText('Not measured',{exact:true})).toHaveCount(3);
    await expect(panel.getByRole('heading',{name:'Department workload'})).toHaveCount(0);
    await expect(panel.getByRole('heading',{name:'Friction Radar and Business Impact'})).toHaveCount(0);
    await panel.getByLabel('Event measurement period').selectOption('7');
    await expect(panel.getByText('7-day event measurements',{exact:false})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}

test('V10.7 HR Radar and Impact context stays separate',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',async route=>{
    const p=new URL(route.request().url()).pathname;
    return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:p.endsWith('/intelligence')?{counts:{}}:[]});
  });
  await page.route('**/api/hr-operations-intelligence?**',async route=>route.fulfill({json:{as_of:'2026-12-15T12:00:00Z',period_days:30,scope:'organization',helpdesk:{active:1,overdue:0,due_soon:0,unassigned:0,sla_percent:50,within_sla:1,first_resolutions:2,resolution:{mean_hours:24.5,samples:2}},work:{active:1,pending_approvals:0,blocked:1,overdue:0,due_soon:0,approval_turnaround:{mean_hours:10,samples:1}},documents:{issued:2,drafts:1,revoked:0},offboarding:{active:1,ready:1,not_ready:0,awaiting_review:0,last_day_reached_not_ready:0},recommendations:[],departments:[{department:'Finance',helpdesk:1,work:1,offboarding:1}],owners:[{owner_id:1,open_items:1}],limitations:[]}}));
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Operations Intelligence',exact:true}).click();
  const panel=page.getByRole('region',{name:'Operations Intelligence'});
  await expect(panel.getByText('50%',{exact:true})).toBeVisible();
  await expect(panel.getByText('10 h',{exact:true})).toBeVisible();
  await expect(panel.getByText('Finance',{exact:true})).toBeVisible();
  await expect(panel.getByText('Active radar findings',{exact:true})).toBeVisible();
  await expect(panel.getByText('Recorded radar events',{exact:true})).toBeVisible();
  await expect(panel.getByText('Existing detector and impact results, separate cohort; not added to operations totals.')).toBeVisible();
});

for(const width of [375,768,1100,1440,1920]){
  test('V10.8 five-panel keyboard navigation and layout '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    await page.route('**/api/hr-operations/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      return route.fulfill({json:p.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:p.endsWith('/intelligence')?{counts:{}}:[]});
    });
    await page.route('**/api/hr-documents**',route=>route.fulfill({json:[]}));
    await page.route('**/api/hr-work/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,active:0,blocked:0,overdue:0,due_soon:0}:[]}));
    await page.route('**/api/hr-offboarding/**',route=>route.fulfill({json:[]}));
    await page.route('**/api/hr-operations-intelligence?**',route=>route.fulfill({json:{as_of:'2026-12-15T12:00:00Z',period_days:30,scope:'organization',helpdesk:{active:0,overdue:0,due_soon:0,unassigned:0,sla_percent:null,within_sla:0,first_resolutions:0,resolution:{mean_hours:null,samples:0}},work:{active:0,pending_approvals:0,blocked:0,overdue:0,due_soon:0,approval_turnaround:{mean_hours:null,samples:0}},documents:{issued:0,drafts:0,revoked:0},offboarding:{active:0,ready:0,not_ready:0,awaiting_review:0,last_day_reached_not_ready:0},recommendations:[],departments:[],owners:[],limitations:[]}}));
    await page.goto(base+'/app/hr-operations');
    const nav=page.getByRole('navigation',{name:'HR Operations sections'});
    for(const name of ['Helpdesk','Document Centre','Approvals & Tasks','Offboarding','Operations Intelligence']){
      const button=nav.getByRole('button',{name,exact:true});
      await button.focus();
      await expect(button).toBeFocused();
      expect(await button.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      await button.press('Enter');
      await expect(button).toHaveAttribute('aria-pressed','true');
      await expect(page.getByText('Loading workspace…',{exact:true})).toHaveCount(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    }
    await expect(page.getByRole('region',{name:'Operations Intelligence'})).toBeVisible();
  });
}
test('V10.8 intelligence API failure and recovery',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  let recovering=false;
  await page.route('**/api/hr-operations-intelligence?**',route=>{
    if(!recovering)return route.fulfill({status:503,json:{detail:'Temporary synthetic failure'}});
    return route.fulfill({json:{as_of:'2026-12-15T12:00:00Z',period_days:30,scope:'authorized_records',helpdesk:{active:0,overdue:0,due_soon:0,unassigned:0,sla_percent:null,within_sla:0,first_resolutions:0,resolution:{mean_hours:null,samples:0}},work:{active:0,pending_approvals:0,blocked:0,overdue:0,due_soon:0,approval_turnaround:{mean_hours:null,samples:0}},documents:{issued:0},offboarding:{active:0,ready:0,not_ready:0,awaiting_review:0,last_day_reached_not_ready:0},recommendations:[],departments:[],owners:[],limitations:[]}});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Operations Intelligence',exact:true}).click();
  const panel=page.getByRole('region',{name:'Operations Intelligence'});
  await expect(panel.getByRole('alert')).toContainText('Temporary synthetic failure');
  recovering=true;
  await panel.getByRole('button',{name:'Refresh intelligence'}).click();
  await expect(panel.getByText('Authorized records only',{exact:false})).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('V10.8 HR document provenance and accessible form controls',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:[]}));
  const doc={id:91,employee_id:1,template_id:2,title:'Experience Certificate',status:'Issued',version:2};
  await page.route('**/api/hr-documents**',route=>{
    const p=new URL(route.request().url()).pathname;
    return route.fulfill({json:p.endsWith('/templates')?[]:p.endsWith('/91')?{...doc,versions:[{version:2,sha256:'synthetic',template_provenance:{template_id:2,template_version:2,template_sha256:'synthetic-template'}},{version:1,sha256:'synthetic',template_provenance:null}],events:[]}:[doc]});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Document Centre',exact:true}).click();
  await page.getByRole('button',{name:/Experience Certificate/}).click();
  const detail=page.getByRole('region',{name:'Document details'});
  await expect(detail.getByText('Historical template attribution unavailable')).toBeVisible();
  await expect(detail.getByText('Template #2 · v2', {exact:false})).toBeVisible();
  const reason=detail.getByLabel('Decision reason');
  await reason.focus();
  await expect(reason).toBeFocused();
  expect(await reason.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

test('V10.8 rendered Deep Emerald header contrast and keyboard focus',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:[]}));
  await page.goto(base+'/app/hr-operations');
  const header=page.locator('.hr-ops .app-page-header');
  await expect(header).toBeVisible();
  const contrasts=await header.evaluate(el=>{
    const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
    const lum=c=>c.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const bg=getComputedStyle(el).backgroundImage.match(/rgb\([^)]*\)/g);
    if(!bg||bg.length!==2)throw Error('Expected two rendered gradient stops');
    return [...el.querySelectorAll('h1,p,.module-header-kicker')].map(n=>({text:n.textContent,ratio:Math.min(...bg.map(b=>{const a=lum(rgb(getComputedStyle(n).color)),z=lum(rgb(b));return (Math.max(a,z)+.05)/(Math.min(a,z)+.05)}))}));
  });
  for(const c of contrasts){console.log('V10.8 contrast',c.text,c.ratio.toFixed(2));expect(c.ratio).toBeGreaterThanOrEqual(4.5)}
  const button=page.getByRole('navigation',{name:'HR Operations sections'}).getByRole('button',{name:'Helpdesk',exact:true});
  await page.keyboard.press('Tab');
  await button.focus();
  await expect(button).toBeFocused();
  const focus=await button.evaluate(el=>({style:getComputedStyle(el).outlineStyle,width:parseFloat(getComputedStyle(el).outlineWidth),visible:el.matches(':focus-visible')}));
  expect(focus.visible).toBeTruthy();expect(focus.style).not.toBe('none');expect(focus.width).toBeGreaterThanOrEqual(3);
  await page.emulateMedia({forcedColors:'active'});
  expect(await button.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe('none');
});


// V11.2: preserve the existing 54 tests and add capability-gated payroll coverage.
for(const width of [375,768,1100,1440,1920]){
  test('V11.2 payroll period workspace '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    let rows=[];
    await page.route('**/api/payroll/**',async route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','period.manage'],own_employee_id:1}});
      if(route.request().method()==='POST'){
        const body=route.request().postDataJSON();
        if(path.endsWith('/lock')){
          expect(body.expected_version).toBe(1);
          rows=[{...rows[0],status:'Locked',version:2}];
          return route.fulfill({json:rows[0]});
        }
        expect(body.currency).toBe('INR');
        rows=[{id:1,year:body.year,month:body.month,currency:'INR',status:'Open',version:1}];
        return route.fulfill({status:201,json:rows[0]});
      }
      return route.fulfill({json:rows});
    });
    await page.goto(base+'/app/payroll');
    await expect(page.getByRole('heading',{name:'Payroll & Compensation'})).toBeVisible();
    await expect(page.getByText('No payroll periods available.')).toBeVisible();
    await page.getByLabel('Year').fill('2026');
    await page.getByLabel('Month').selectOption('12');
    const create=page.getByRole('button',{name:'Create period'});
    await create.focus();
    expect(await create.evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThanOrEqual(3);
    await create.press('Enter');
    await expect(page.getByText('2026 / 12')).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Lock period'}).click();
    await expect(page.getByText('INR · Locked')).toBeVisible();
    await expect(page.getByRole('button',{name:'Lock period'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  });
}
for(const role of ['hr','admin','manager','employee']){
  test('V11.2 payroll capability denial '+role,async({page})=>{
    await loginFixture(page,role);
    await page.route('**/api/payroll/access',route=>route.fulfill({json:{capabilities:[],own_employee_id:null}}));
    await page.route('**/api/payroll/periods',()=>{throw Error('Restricted account must not request periods');});
    await page.goto(base+'/app/payroll');
    await expect(page.getByRole('heading',{name:'Restricted payroll access'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Create period'})).toHaveCount(0);
  });
}


// V11.3: fixed monthly salary configuration and permission isolation.
for(const width of [375,768,1440]){
  test('V11.3 compensation workspace '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    const components=[{id:1,code:'BASIC',name:'Basic',kind:'Earning'},{id:2,code:'DED',name:'Deduction',kind:'Deduction'}];
    let structures=[],history=[];
    const preview={monthly_gross:'25000.11',monthly_deductions:'0.02',monthly_employer_contributions:'0.00',estimated_monthly_net:'25000.09',annual_configured_ctc:'300001.32'};
    await page.route('**/api/payroll/**',async route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['compensation.read','compensation.manage'],own_employee_id:1}});
      if(path.endsWith('/components'))return route.fulfill({json:components});
      if(path.endsWith('/structures')){
        if(route.request().method()==='POST'){
          const body=route.request().postDataJSON();
          expect(body.lines).toEqual([{component_id:1,amount:'25000.11'},{component_id:2,amount:'0.02'}]);
          expect(body.expected_version).toBe(0);
          structures=[{id:1,code:body.code,name:body.name,version:1,lines:body.lines.map(l=>({...components.find(c=>c.id===l.component_id),component_id:l.component_id,amount:l.amount})),preview}];
          return route.fulfill({status:201,json:structures[0]});
        }
        return route.fulfill({json:structures});
      }
      if(path.endsWith('/employees'))return route.fulfill({json:[{id:7,name:'Synthetic employee',employee_id:'EMP-7'}]});
      if(path.endsWith('/employees/7/history')){
        if(route.request().method()==='POST'){
          const body=route.request().postDataJSON();
          expect(body).toEqual({structure_id:1,effective_from:'2027-01-01'});
          history=[{id:1,effective_from:body.effective_from,effective_until_exclusive:null,structure:structures[0]}];
          return route.fulfill({status:201,json:history});
        }
        return route.fulfill({json:history});
      }
      return route.fulfill({status:404,json:{detail:'Unexpected path'}});
    });
    await page.goto(base+'/app/payroll');
    await expect(page.getByRole('heading',{name:'Salary structures & compensation'})).toBeVisible();
    await page.getByLabel('Structure code',{exact:true}).fill('MONTHLY');
    await page.getByLabel('Structure name',{exact:true}).fill('Monthly');
    await page.getByLabel('Salary component 1',{exact:true}).selectOption('1');
    await page.getByLabel('Monthly amount 1',{exact:true}).fill('25000.11');
    await page.getByRole('button',{name:'Add salary line'}).click();
    await page.getByLabel('Salary component 2',{exact:true}).selectOption('2');
    await page.getByLabel('Monthly amount 2',{exact:true}).fill('0.02');
    await expect(page.getByText('₹25000.09',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Publish structure'}).click();
    await expect(page.getByText('Salary structure published.')).toBeVisible();
    await page.getByLabel('Employee',{exact:true}).selectOption('7');
    await page.getByLabel('Assignment structure',{exact:true}).selectOption('1');
    await page.getByLabel('Effective from',{exact:true}).fill('2027-01-01');
    await page.getByRole('button',{name:'Assign compensation'}).click();
    await expect(page.getByText('Effective 2027-01-01 · No subsequent revision')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  });
}
test('V11.3 compensation read only',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>route.fulfill({json:route.request().url().endsWith('/access')?{capabilities:['compensation.read'],own_employee_id:null}:[]}));
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('heading',{name:'Salary structures & compensation'})).toBeVisible();
  await expect(page.getByText('No salary components configured.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Create component'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Publish structure'})).toHaveCount(0);
});
test('V11.3 compensation denied API',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>route.request().url().endsWith('/access')?route.fulfill({json:{capabilities:['compensation.read'],own_employee_id:null}}):route.fulfill({status:403,json:{detail:'Payroll capability required'}}));
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('heading',{name:'Compensation access restricted'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Publish structure'})).toHaveCount(0);
});


// V11.4: processing, snapshot history and capability isolation.
for(const width of [375,768,1440]){
  test('V11.4 payroll processing '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    const period={id:8,year:2026,month:12,status:'Open',latest_revision:0};
    const people=[{id:7,employee_code:'RUN-7',name:'Synthetic worker',eligibility_issue:null},{id:9,employee_code:'RUN-9',name:'Synthetic review',eligibility_issue:'PARTIAL_MONTH_REVIEW'}];
    let runs=[],adjustments=[];
    const row={id:21,employee_id:7,employee_code:'RUN-7',employee_name:'Synthetic worker',status:'Calculated',issue:null,gross:'10000.13',deductions:'0.01',employer:'100.02',net:'10000.12'};
    await page.route('**/api/payroll/**',async route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      const method=route.request().method();
      if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','compensation.manage','run.prepare'],own_employee_id:null}});
      if(path.endsWith('/processing/periods'))return route.fulfill({json:[period]});
      if(path.endsWith('/processing/periods/8/candidates'))return route.fulfill({json:people});
      if(path.endsWith('/processing/periods/8/adjustments'))return route.fulfill({json:adjustments});
      if(path.endsWith('/processing/adjustments')&&method==='POST'){
        const body=route.request().postDataJSON();
        expect(body).toEqual({period_id:8,employee_id:7,reference:'BONUS_TEST',category:'Bonus',amount:'0.02'});
        adjustments=[{id:1,...body,kind:'Earning',voided:false}];
        return route.fulfill({status:201,json:adjustments[0]});
      }
      if(path.endsWith('/processing/runs')){
        if(method==='POST'){
          expect(route.request().postDataJSON()).toEqual({period_id:8,expected_revision:0});
          runs=[{id:11,period_id:8,year:2026,month:12,currency:'INR',revision:1,status:'Blocked',candidate_count:2,calculated_count:1,blocked_count:1,gross:'10000.13',deductions:'0.01',employer:'100.02',net:'10000.12'}];
          period.latest_revision=1;
          return route.fulfill({status:201,json:runs[0]});
        }
        return route.fulfill({json:runs});
      }
      if(path.endsWith('/processing/runs/11/entries'))return route.fulfill({json:[row,{id:22,employee_id:9,employee_code:'RUN-9',employee_name:'Synthetic review',status:'Blocked',issue:'PARTIAL_MONTH_REVIEW',net:null}]});
      if(path.endsWith('/processing/runs/11/entries/21/lines'))return route.fulfill({json:[{code:'BONUS_TEST',name:'Bonus',kind:'Earning',source:'Adjustment',amount:'0.02'}]});
      return route.fulfill({json:[]});
    });
    await page.goto(base+'/app/payroll');
    await expect(page.getByRole('heading',{name:'Payroll Command Centre'})).toBeVisible();
    await page.getByLabel('Processing period',{exact:true}).selectOption('8');
    await page.getByLabel('Adjustment employee',{exact:true}).selectOption('7');
    await page.getByLabel('Adjustment reference',{exact:true}).fill('BONUS_TEST');
    await page.getByLabel('Adjustment amount',{exact:true}).fill('0.02');
    await page.getByRole('button',{name:'Record adjustment'}).click();
    await expect(page.getByText('BONUS_TEST · ₹0.02',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Calculate payroll snapshot'}).click();
    await expect(page.getByText('Revision 1 · Blocked · Historical estimate, not approved or paid.')).toBeVisible();
    const registerRow=page.getByRole('listitem').filter({has:page.getByText('RUN-7 · Synthetic worker',{exact:true})});
    await expect(registerRow).toBeVisible();
    await expect(page.getByText('Blocked · Partial month requires review',{exact:true})).toBeVisible();
    await registerRow.getByRole('button',{name:'View breakdown'}).click();
    await expect(page.getByRole('heading',{name:'Calculation breakdown'})).toBeVisible();
    await expect(page.getByText('Earning · Adjustment',{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  });
}
test('V11.4 processing requires explicit run grant',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read'],own_employee_id:null}});
    if(path.includes('/processing/'))throw Error('Processing API called without run.prepare');
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('heading',{name:'Salary structures & compensation'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Payroll Command Centre'})).toHaveCount(0);
});
test('V11.4 locked period disables calculation and adjustments',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','compensation.manage','run.prepare'],own_employee_id:null}});
    if(path.endsWith('/processing/periods'))return route.fulfill({json:[{id:8,year:2026,month:12,status:'Locked',latest_revision:1}]});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await page.getByLabel('Processing period',{exact:true}).selectOption('8');
  await expect(page.getByRole('button',{name:'Calculate payroll snapshot'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Record adjustment'})).toHaveCount(0);
});


// V11.5: governance workspace with synthetic, server-authorized actions.
for(const width of [375,768,1440]){
  test('V11.5 independent payroll review '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    const run={id:19,period_id:8,year:2026,month:12,revision:2,status:'Calculated',calculated_count:1,blocked_count:0,gross:'25000.11',deductions:'0.02',employer:'0.00',net:'25000.09'};
    let approval={id:21,status:'Submitted',version:1,run,allowed_actions:['Review','Reject']};
    const entries=[{employee_id:7,employee_code:'GOV-7',employee_name:'Synthetic worker',status:'Calculated',net:'25000.09',lines:[{name:'Basic',kind:'Earning',source:'Structure',amount:'25000.11'}]}];
    await page.route('**/api/payroll/**',async route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','run.approve','audit.read'],own_employee_id:null}});
      if(path.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[approval]}});
      if(path.endsWith('/approvals/21/entries'))return route.fulfill({json:entries});
      if(path.endsWith('/approvals/21/history'))return route.fulfill({json:[{version:1,action:'Submit',actor_id:10,created_at:'2026-12-15T09:00:00'},...(approval.version>=2?[{version:2,action:'Review',actor_id:11,created_at:'2026-12-15T09:01:00'}]:[]),...(approval.version>=3?[{version:3,action:'Approve',actor_id:11,created_at:'2026-12-15T09:02:00'}]:[])]});
      if(path.endsWith('/approvals/21/decision')){
        const body=route.request().postDataJSON();
        if(approval.version===1){expect(body).toEqual({expected_version:1,action:'Review'});approval={...approval,status:'UnderReview',version:2,allowed_actions:['Approve','Reject']};}
        else{expect(body).toEqual({expected_version:2,action:'Approve'});approval={...approval,status:'Approved',version:3,allowed_actions:['Reject']};}
        return route.fulfill({json:approval});
      }
      return route.fulfill({json:[]});
    });
    await page.goto(base+'/app/payroll');
    const panel=page.getByRole('region',{name:'Payroll Approval Centre'});
    await expect(panel.getByRole('heading',{name:'Payroll Approval Centre'})).toBeVisible();
    await panel.getByLabel('Approval record',{exact:true}).selectOption('21');
    await expect(panel.getByText('GOV-7 · Synthetic worker',{exact:true})).toBeVisible();
    await panel.getByText('Salary calculation lines',{exact:true}).click();
    await expect(panel.getByText('₹25000.11',{exact:true}).last()).toBeVisible();
    await expect(panel.getByRole('button',{name:'Reject payroll'})).toBeDisabled();
    await panel.getByRole('button',{name:'Start independent review'}).click();
    await expect(panel.getByRole('region',{name:'Confirm payroll decision'})).toBeVisible();
    await panel.getByRole('button',{name:'Cancel decision'}).click();
    await expect(panel.getByRole('region',{name:'Confirm payroll decision'})).toHaveCount(0);
    expect(approval.version).toBe(1);
    await panel.getByRole('button',{name:'Start independent review'}).click();
    const reviewResponse=page.waitForResponse(response=>response.url().endsWith('/approvals/21/decision')&&response.request().method()==='POST');
    await panel.getByRole('button',{name:'Confirm decision',exact:true}).click();
    expect((await reviewResponse).status()).toBe(200);
    await expect(panel).toHaveCount(1);
    await expect(panel.getByLabel('Approval record',{exact:true})).toHaveValue('21');
    await expect(panel.getByRole('button',{name:'Approve payroll'})).toBeEnabled();
    await panel.getByRole('button',{name:'Approve payroll'}).click();
    await expect(panel.getByRole('region',{name:'Confirm payroll decision'})).toBeVisible();
    const approveResponse=page.waitForResponse(response=>response.url().endsWith('/approvals/21/decision')&&response.request().method()==='POST');
    await panel.getByRole('button',{name:'Confirm decision',exact:true}).click();
    expect((await approveResponse).status()).toBe(200);
    await expect(panel.getByText('Approve · version 3',{exact:true})).toBeVisible();
    await expect(panel).toHaveCount(1);
    await expect(panel.getByLabel('Approval record',{exact:true})).toHaveValue('21');
    await expect(panel.getByRole('button',{name:'Finalize payroll'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  });
}
test('V11.5 independent finalization workspace',async({page})=>{
  await loginFixture(page,'hr');
  const run={id:19,period_id:8,year:2026,month:12,revision:2,status:'Calculated',calculated_count:1,blocked_count:0,gross:'25000.11',deductions:'0.02',employer:'0.00',net:'25000.09'};
  let approval={id:21,status:'Approved',version:3,run,allowed_actions:['Finalize']};
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','run.finalize'],own_employee_id:null}});
    if(path.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[approval]}});
    if(path.endsWith('/approvals/21/entries'))return route.fulfill({json:[{employee_id:7,employee_code:'GOV-7',employee_name:'Synthetic worker',status:'Calculated',net:'25000.09',lines:[]}]});
    if(path.endsWith('/approvals/21/history'))throw Error('Audit history requested without permission');
    if(path.endsWith('/approvals/21/decision')){
      expect(route.request().postDataJSON()).toEqual({expected_version:3,action:'Finalize'});
      approval={...approval,status:'Finalized',version:4,allowed_actions:[]};return route.fulfill({json:approval});
    }
    if(path.endsWith('/payroll/periods'))return route.fulfill({json:[{id:8,year:2026,month:12,status:'Open',currency:'INR',version:1}]});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'Payroll Approval Centre'});
  await panel.getByLabel('Approval record',{exact:true}).selectOption('21');
  await expect(panel.getByRole('button',{name:'Approve payroll'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Finalize payroll'}).click();
  await expect(panel.getByRole('region',{name:'Confirm payroll decision'})).toBeVisible();
  const finalizeResponse=page.waitForResponse(response=>response.url().endsWith('/approvals/21/decision')&&response.request().method()==='POST');
  await panel.getByRole('button',{name:'Confirm decision',exact:true}).click();
  expect((await finalizeResponse).status()).toBe(200);
  await expect(panel.getByText('Finalized estimate — period locked. No salary payment has been initiated.')).toBeVisible();
  await expect(panel).toHaveCount(1);
  await expect(panel.getByLabel('Approval record',{exact:true})).toHaveValue('21');
  await expect(page.getByText('INR · Locked',{exact:true})).toBeVisible();
  await expect(panel.getByRole('heading',{name:'Confidential approval timeline'})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Finalize payroll'})).toHaveCount(0);
});
test('V11.5 governance requires explicit permission',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read'],own_employee_id:null}});
    if(path.includes('/governance/'))throw Error('Governance API requested without permission');
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('heading',{name:'Salary structures & compensation'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Payroll Approval Centre'})).toHaveCount(0);
});


// V11.6 synthetic salary statement acceptance. Backend ownership is independently tested.
const slipFixture={id:31,employee_id:7,employee_code:'PS-7',employee_name:'Synthetic worker',year:2026,month:12,currency:'INR',status:'Generated',sha256:'a'.repeat(64),can_publish:false};
for(const width of [375,768,1440]){
  test('V11.6 finalized payslip generation '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    let slips=[],generated=false,posts=0;
    await page.route('**/api/payroll/**',route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','payslip.read','run.prepare'],own_employee_id:null}});
      if(path.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[]}});
      if(path.endsWith('/payslips/finalizations'))return route.fulfill({json:[{id:12,year:2026,month:12,revision:2}]});
      if(path.endsWith('/finalizations/12/employees'))return route.fulfill({json:[{employee_id:7,employee_code:'PS-7',employee_name:'Synthetic worker',generated}]});
      if(path.endsWith('/payslips/generate')){
        expect(route.request().method()).toBe('POST');
        expect(route.request().postDataJSON()).toEqual({finalization_id:12,employee_id:7});
        posts++;generated=true;slips=[slipFixture];return route.fulfill({status:201,json:slipFixture});
      }
      if(path.endsWith('/payslips'))return route.fulfill({json:slips});
      return route.fulfill({json:[]});
    });
    await page.goto(base+'/app/payroll');
    const panel=page.getByRole('region',{name:'Payslip Centre',exact:true});
    await panel.getByLabel('Finalized payroll',{exact:true}).selectOption('12');
    await panel.getByLabel('Statement employee',{exact:true}).selectOption('7');
    await panel.getByRole('button',{name:'Generate payslip',exact:true}).click();
    await expect(panel.getByRole('region',{name:'Confirm salary statement action'})).toBeVisible();
    await panel.getByRole('button',{name:'Cancel action'}).click();
    expect(posts).toBe(0);
    await panel.getByRole('button',{name:'Generate payslip',exact:true}).click();
    await panel.getByRole('button',{name:'Confirm action'}).click();
    await expect(panel.getByText('Salary statement generated.',{exact:true})).toBeVisible();
    await expect(panel.getByText('PS-7 · Synthetic worker',{exact:true})).toBeVisible();
    await expect(panel.getByRole('button',{name:'Publish payslip'})).toHaveCount(0);
    await expect(panel.getByRole('button',{name:'Generate payslip',exact:true})).toBeDisabled();
    await expect(panel).toHaveCount(1);
    expect(posts).toBe(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  });
}
test('V11.6 independent publication and confidential history',async({page})=>{
  await loginFixture(page,'hr');
  let slip={...slipFixture,can_publish:true};
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','payslip.read','run.finalize','audit.read'],own_employee_id:null}});
    if(path.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[]}});
    if(path.endsWith('/payslips/31/publish')){
      expect(route.request().method()).toBe('POST');slip={...slip,status:'Published',can_publish:false};return route.fulfill({json:slip});
    }
    if(path.endsWith('/payslips/31/history'))return route.fulfill({json:[{action:'Published',actor_id:11,created_at:'2026-12-15T09:00:00'}]});
    if(path.endsWith('/payslips'))return route.fulfill({json:[slip]});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'Payslip Centre',exact:true});
  await expect(panel.getByRole('button',{name:'Generate payslip'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Publish payslip'}).click();
  await expect(panel.getByRole('region',{name:'Confirm salary statement action'})).toBeVisible();
  await panel.getByRole('button',{name:'Confirm action'}).click();
  await expect(panel.getByText('Salary statement published.',{exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Publish payslip'})).toHaveCount(0);
  await panel.getByRole('button',{name:'View audit history'}).click();
  await expect(panel.getByText('Actor #11 · 2026-12-15T09:00:00',{exact:true})).toBeVisible();
  await expect(panel).toHaveCount(1);
});
test('V11.6 employee published statement download',async({page})=>{
  await loginFixture(page,'employee');
  await page.context().addCookies([{name:'humavelios_auth',value:'synthetic-test-only',url:base,httpOnly:true,sameSite:'Lax'}]);
  await page.route('**/api/payroll/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:[],own_employee_id:7}});
    if(path.endsWith('/payslips/31/pdf')){
      const headers=await route.request().allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers.cookie?.split(';').map(v=>v.trim())).toContain('humavelios_auth=synthetic-test-only');
      return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\nSynthetic fixture\n%%EOF'});
    }
    if(path.endsWith('/payslips'))return route.fulfill({json:[{...slipFixture,status:'Published'}]});
    throw Error('Unexpected employee payroll API '+path);
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'My Payslips',exact:true});
  await expect(panel.getByRole('heading',{name:'My Payslips'})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Generate payslip'})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Publish payslip'})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'View audit history'})).toHaveCount(0);
  const download=page.waitForEvent('download');
  await panel.getByRole('button',{name:'Download PDF'}).click();
  expect((await download).suggestedFilename()).toBe('payslip-31.pdf');
  await expect(panel.getByText('Salary statement downloaded.',{exact:true})).toBeVisible();
});
test('V11.6 unlinked employee has no payslip access',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{capabilities:[],own_employee_id:null}});
    if(path.includes('/payslips'))throw Error('Unlinked employee requested payslips');
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('heading',{name:'Restricted payroll access'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'My Payslips'})).toHaveCount(0);
});


// V11.7: synthetic register; genuine authorization and settlement tested separately by API CI.
const paymentFixture=(id,name)=>({entry_id:id,employee_code:'PAY-'+id,employee_name:name,net:'25000.09',currency:'INR',status:'Unrecorded',record:null,allowed_actions:[],can_record:true});
for(const width of [375,768,1440]){
  test('V11.7 bulk payment register '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    let rows=[paymentFixture(7,'Synthetic worker A'),paymentFixture(8,'Synthetic worker B')],posts=0;
    await page.route('**/api/payroll/**',route=>{
      const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:true}});
      if(path.endsWith('/disbursements/access'))return route.fulfill({json:{capabilities:['disbursement.read','disbursement.prepare']}});
      if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:[],own_employee_id:null}});
      if(path.endsWith('/disbursements/finalizations'))return route.fulfill({json:[{id:12,year:2026,month:12,revision:2}]});
      if(path.endsWith('/finalizations/12/entries'))return route.fulfill({json:rows});
      if(path.endsWith('/disbursements/bulk')){
        expect(route.request().postDataJSON()).toEqual({records:[{finalization_id:12,entry_id:7,amount:'25000.09',method:'BankTransfer',reference:'SYN-A'},{finalization_id:12,entry_id:8,amount:'25000.09',method:'Cheque',reference:'SYN-B'}]});
        posts++;
        rows=rows.map((r,i)=>({...r,status:'Pending',can_record:false,record:{id:31+i,attempt:1,version:1,reference:i?'SYN-B':'SYN-A',payment_date:null}}));
        return route.fulfill({status:201,json:{count:2,records:rows.map(r=>r.record)}});
      }
      return route.fulfill({json:[]});
    });
    await page.goto(base+'/app/payroll');
    const panel=page.getByRole('region',{name:'Disbursement Centre'});
    await panel.getByLabel('Finalized payroll for payments').selectOption('12');
    await expect(panel.getByText('Synthetic worker A',{exact:true})).toBeVisible();
    await expect(panel.getByText('₹50,000.18',{exact:true}).first()).toBeVisible();
    await panel.getByRole('checkbox',{name:'Record payment'}).nth(0).check();
    await panel.getByRole('checkbox',{name:'Record payment'}).nth(1).check();
    await panel.getByLabel('External reference').nth(0).fill('SYN-A');
    await panel.getByLabel('External reference').nth(1).fill('SYN-B');
    await panel.getByLabel('Payment method').nth(1).selectOption('Cheque');
    await panel.getByRole('button',{name:'Record selected payments (2)',exact:true}).click();
    await panel.getByRole('button',{name:'Cancel action'}).click();
    expect(posts).toBe(0);
    await panel.getByRole('button',{name:'Record selected payments (2)',exact:true}).click();
    await panel.getByRole('button',{name:'Confirm action'}).click();
    await expect(panel.getByText('Payment evidence recorded.',{exact:true})).toBeVisible();
    await expect(panel.locator('.governance-status').filter({hasText:/^Pending$/})).toHaveCount(2);
    await expect(panel.getByRole('button',{name:'Mark Paid'})).toHaveCount(0);
    expect(posts).toBe(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('V11.7 independent payment verification',async({page})=>{
  await loginFixture(page,'hr');
  let row={...paymentFixture(7,'Synthetic worker'),status:'Processing',can_record:false,allowed_actions:['Paid','Failed'],record:{id:31,attempt:1,version:2,reference:'SYN-A',payment_date:null}};
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:true}});
    if(path.endsWith('/disbursements/access'))return route.fulfill({json:{capabilities:['disbursement.read','disbursement.approve']}});
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:[],own_employee_id:null}});
    if(path.endsWith('/disbursements/finalizations'))return route.fulfill({json:[{id:12,year:2026,month:12,revision:2}]});
    if(path.endsWith('/finalizations/12/entries'))return route.fulfill({json:[row]});
    if(path.endsWith('/disbursements/31/decision')){
      expect(route.request().postDataJSON()).toEqual({expected_version:2,action:'Paid',payment_date:'2026-12-15'});
      row={...row,status:'Paid',allowed_actions:[],record:{...row.record,version:3,payment_date:'2026-12-15'}};
      return route.fulfill({json:row.record});
    }
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'Disbursement Centre'});
  await panel.getByLabel('Finalized payroll for payments').selectOption('12');
  await panel.getByRole('button',{name:'Mark Paid'}).click();
  await expect(panel.getByRole('button',{name:'Confirm action'})).toBeDisabled();
  await panel.getByLabel('External payment date').fill('2026-12-15');
  await panel.getByRole('button',{name:'Confirm action'}).click();
  await expect(panel.getByText('Payment decision recorded.',{exact:true})).toBeVisible();
  await expect(panel.locator('.governance-status').filter({hasText:/^Paid$/})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Mark Paid'})).toHaveCount(0);
  await expect(panel.getByRole('checkbox')).toHaveCount(0);
});
test('V11.7 no payment register without explicit grants',async({page})=>{
  await loginFixture(page,'hr');
  let checked=false;
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:true}});
    if(path.endsWith('/disbursements/access')){checked=true;return route.fulfill({json:{capabilities:[]}});}
    if(path.includes('/disbursements/'))throw Error('Unauthorized payment register request');
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:[],own_employee_id:null}});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect.poll(()=>checked).toBe(true);
  await expect(page.getByRole('region',{name:'Disbursement Centre'})).toHaveCount(0);
});

for(const width of [375,1440]){
  test('V11.7.5 unreleased payroll previews '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'hr');
    let paymentRequests=0;
    await page.route('**/api/payroll/**',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
      if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:['period.read'],own_employee_id:null}});
      if(path.endsWith('/payroll/periods'))return route.fulfill({json:[{id:1,year:2026,month:12,currency:'INR',status:'Open',version:1}]});
      if(path.includes('/disbursements'))paymentRequests++;
      return route.fulfill({json:[]});
    });
    await page.goto(base+'/app/payroll');
    const roadmap=page.getByRole('region',{name:'Upcoming payroll capabilities'});
    await expect(roadmap.getByText('Disbursement Centre',{exact:true})).toBeVisible();
    await expect(roadmap.getByText('Coming Soon',{exact:true})).toHaveCount(5);
    await expect(roadmap.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('region',{name:'Disbursement Centre'})).toHaveCount(0);
    await expect(page.getByText('2026 / 12',{exact:true})).toBeVisible();
    expect(paymentRequests).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}
test('V11.7.5 unavailable release service fails closed',async({page})=>{
  await loginFixture(page,'hr');
  let paymentRequests=0;
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({status:503,json:{detail:'Synthetic unavailable'}});
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:[],own_employee_id:null}});
    if(path.includes('/disbursements'))paymentRequests++;
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect(page.getByRole('region',{name:'Upcoming payroll capabilities'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Disbursement Centre'})).toHaveCount(0);
  expect(paymentRequests).toBe(0);
});


test('Admin partial failures preserve users and password controls', async ({page}) => {
  await loginFixture(page,'admin');
  await page.route('**/api/users',route=>route.fulfill({json:[{id:1,email:'admin@example.com',role:'admin',is_active:true}]}));
  await page.route('**/api/audit-logs?**',route=>route.fulfill({status:503,json:{detail:'Audit temporarily unavailable'}}));
  await page.route('**/api/users/employee-link-options?**',route=>route.fulfill({json:[{id:7,full_name:'Synthetic employee',employee_id:'SYN-007'}]}));
  await page.goto(base+'/app/admin');
  await expect(page.getByRole('heading',{name:'User Accounts (1)'})).toBeVisible();
  await expect(page.getByText('Audit logs: Audit temporarily unavailable')).toBeVisible();
  await page.getByRole('button',{name:'Create User',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Create user'});
  const password=dialog.getByLabel('Temporary Password (min 10 chars) *',{exact:true});
  await expect(password).toHaveAttribute('type','password');
  await dialog.getByRole('button',{name:'Generate password'}).click();
  await expect(password).not.toHaveValue('');
  await dialog.getByRole('button',{name:'Show password'}).click();
  await expect(password).toHaveAttribute('type','text');
  await dialog.getByRole('button',{name:'Hide password'}).click();
  await expect(password).toHaveAttribute('type','password');
  await expect(dialog.getByLabel('Link Employee Profile (optional)')).toContainText('Synthetic employee (SYN-007)');
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await page.getByRole('button',{name:'Create User',exact:true}).click();
  await expect(password).toHaveValue('');
});


for (const width of [375,1440]) {
  test('Admin edit operations and dialog keyboard behavior '+width, async ({page})=>{
    await page.setViewportSize({width,height:900});
    await loginFixture(page,'admin');
    const accounts=[{id:1,email:'admin@example.com',role:'admin',is_active:true},{id:2,email:'worker@example.com',role:'employee',is_active:true,employee_id:null}];
    const changes=[];
    await page.route('**/api/users',route=>route.fulfill({json:accounts}));
    await page.route('**/api/audit-logs?**',route=>route.fulfill({json:[]}));
    await page.route('**/api/users/employee-link-options?**',route=>route.fulfill({json:[{id:7,full_name:'Synthetic person',employee_id:'SYN-007'}]}));
    await page.route('**/api/users/2**',async route=>{
      const body=route.request().postDataJSON();
      changes.push({path:new URL(route.request().url()).pathname,body});
      if (body.role) accounts[1].role=body.role;
      if ('employee_id' in body) {accounts[1].employee_id=body.employee_id;accounts[1].employee_name=body.employee_id?'Synthetic person':null;}
      await route.fulfill({json:accounts[1]});
    });
    await page.goto(base+'/app/admin');
    const self=page.getByRole('row').filter({hasText:'admin@example.com'});
    const worker=page.getByRole('row').filter({hasText:'worker@example.com'});
    await expect(self.getByRole('button',{name:'Edit role'})).toBeDisabled();
    await expect(self.getByRole('button',{name:'Deactivate'})).toBeDisabled();
    await worker.getByRole('button',{name:'Link profile'}).click();
    let dialog=page.getByRole('dialog',{name:'Edit user'});
    await dialog.getByLabel('Link Employee Profile (optional)').selectOption('7');
    await dialog.getByRole('button',{name:'Save changes'}).click();
    await expect(worker).toContainText('Synthetic person');
    expect(changes[0]).toEqual({path:'/api/users/2/employee',body:{employee_id:7}});
    await worker.getByRole('button',{name:'Link profile'}).click();
    await dialog.getByLabel('Link Employee Profile (optional)').selectOption('');
    await dialog.getByRole('button',{name:'Save changes'}).click();
    await expect(worker).not.toContainText('Synthetic person');
    expect(changes[1].body).toEqual({employee_id:null});
    await worker.getByRole('button',{name:'Edit role'}).click();
    await dialog.getByLabel('Role *',{exact:true}).selectOption('manager');
    await dialog.getByRole('button',{name:'Save changes'}).click();
    await expect(worker).toContainText('manager');
    expect(changes[2].body).toEqual({role:'manager'});
    await worker.getByRole('button',{name:'Reset password'}).click();
    await dialog.getByRole('button',{name:'Generate password'}).click();
    await dialog.getByRole('button',{name:'Save changes'}).click();
    await expect(dialog).toHaveCount(0);
    expect(Object.keys(changes[3].body)).toEqual(['password']);
    expect(changes[3].body.password.length).toBeGreaterThanOrEqual(10);
    await worker.getByRole('button',{name:'Reset password'}).click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(worker.getByRole('button',{name:'Reset password'})).toBeFocused();
    expect(changes.length).toBe(4);
  });
}

test('workspace keyboard skip and quick jump modal', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await loginFixture(page,'hr');
  await page.goto(base+'/app/action-centre');
  await expect(page.getByRole('heading',{name:'HR Action Centre'})).toBeVisible();
  const skip = page.getByRole('link',{name:'Skip to workspace content'});
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#workspace-main')).toBeFocused();
  const trigger = page.getByRole('button',{name:/Quick jump/});
  await trigger.click();
  const dialog = page.getByRole('dialog',{name:'Quick jump'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Jump to module')).toBeFocused();
  await dialog.getByLabel('Jump to module').fill('no matching synthetic module');
  await expect(dialog.getByText('No matching modules.')).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el=>el.contains(document.activeElement)||document.activeElement===document.body)).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await expect(dialog.getByLabel('Jump to module')).toHaveValue('');
  await dialog.getByRole('button',{name:'Close quick jump'}).click();
  await expect(dialog).toHaveCount(0);
});

test('V12.4.2 mobile navigation focus and resize recovery', async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  await loginFixture(page,'hr');
  await page.goto(base+'/app/action-centre');
  const trigger = page.getByRole('button',{name:'Open workspace navigation'});
  await trigger.click();
  const drawer = page.getByRole('dialog',{name:'Workspace navigation'});
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button',{name:'Close sidebar'})).toBeFocused();
  await expect(page.locator('.app-main-wrap')).toHaveAttribute('inert','');
  await drawer.getByRole('button',{name:'Sign out'}).focus();
  await page.keyboard.press('Tab');
  await expect(drawer.getByRole('link',{name:'HumaveliOS overview'})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('.app-main-wrap')).not.toHaveAttribute('inert','');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await trigger.click();
  await page.setViewportSize({width:1440,height:900});
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.app-main-wrap')).not.toHaveAttribute('inert','');
});


test('Overview distinguishes total service failure from empty metrics and retries', async ({page}) => {
  await loginFixture(page,'hr');
  let unavailable = true;
  await page.route(/\/api\/(analytics\/summary|onboarding\/summary|goals\/summary|recruitment\/summary|people-friction)$/, route => {
    if (unavailable) return route.fulfill({status:503,json:{detail:'Synthetic outage'}});
    return route.fulfill({json:{}});
  });
  await page.goto(base+'/app');
  await expect(page.getByText('Workspace metrics are temporarily unavailable. Please retry.')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
});

test('Employee overview distinguishes unavailable onboarding from an empty plan list', async ({page}) => {
  await loginFixture(page,'employee');
  let unavailable = true;
  await page.route('**/api/onboarding', route => unavailable ? route.fulfill({status:503,json:{detail:'Synthetic outage'}}) : route.fulfill({json:[]}));
  await page.goto(base+'/app');
  await expect(page.getByText('Onboarding unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('No active onboarding plan',{exact:true})).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByText('No active onboarding plan',{exact:true})).toBeVisible();
});


test('V12.4.4 shared workspace controls follow light and dark theme tokens', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await loginFixture(page,'hr');
  await page.goto(base+'/app/action-centre');
  const primary = page.getByRole('link',{name:'Add Employee',exact:true});
  await expect(primary).toBeVisible();
  const matchesBrand = () => primary.evaluate(el => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--brand-primary)';
    el.appendChild(probe);
    const matches = getComputedStyle(el).backgroundColor === getComputedStyle(probe).color;
    probe.remove();
    return matches;
  });
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  await expect.poll(matchesBrand).toBe(true);
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await expect.poll(matchesBrand).toBe(true);
  await expect(primary).toHaveCSS('color','rgb(16, 25, 33)');
  await page.getByRole('button',{name:/Quick jump/}).click();
  const input=page.getByRole('dialog',{name:'Quick jump'}).getByLabel('Jump to module');
  await expect(input).toHaveCSS('background-color','rgb(23, 35, 46)');
  await expect(input).toHaveCSS('color','rgb(237, 245, 247)');
});

async function attendanceFixture(page,role,{configured=true}={}) {
  await loginFixture(page,role);
  const day=new Date().toISOString().slice(0,10);
  let clock=[],requests=role==='manager'?[{id:5,employee_id:21,leave_type_id:1,start_date:day,end_date:day,days:1,status:'Pending',version:1}]:[];
  await page.route('**/api/attendance-leave/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.split('/attendance-leave')[1],method=req.method();
    if(path==='/access')return route.fulfill({json:{role,own_employee_id:20,configure:role==='hr',team_review:['manager','hr'].includes(role),aggregate:role==='admin',clock_timezone:'UTC',leave_unit:'calendar days'}});
    if(path==='/summary')return route.fulfill({json:{start:day,end:day,attendance_records:clock.length,completed_records:clock.filter(r=>r.status==='Completed').length,open_records:clock.filter(r=>r.status==='Checked In').length,leave_requests_by_status:{Pending:requests.filter(r=>r.status==='Pending').length},daily_attendance:clock.length?[{date:day,recorded:clock.length,completed:clock.filter(r=>r.status==='Completed').length,open:clock.filter(r=>r.status==='Checked In').length}]:[],scope:role==='hr'?'all':role==='manager'?'assigned_and_own':'own'}});
    if(path==='/clock/in'){clock=[{id:1,employee_id:20,work_date:day,check_in_at:day+'T09:00:00Z',check_out_at:null,status:'Checked In',worked_minutes:null}];return route.fulfill({status:201,json:clock[0]});}
    if(path==='/clock/out'){clock[0]={...clock[0],check_out_at:day+'T10:00:00Z',status:'Completed',worked_minutes:60};return route.fulfill({json:clock[0]});}
    if(path==='/attendance'){const status=url.searchParams.get('status'),offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||50);return route.fulfill({json:clock.filter(row=>!status||row.status===status).slice(offset,offset+limit)});}
    if(path==='/leave-types')return route.fulfill({json:configured?[{id:1,code:'ANNUAL',label:'Annual leave',active:true}]:[]});
    if(path==='/allocations')return route.fulfill({json:[{employee_id:20,leave_type_id:1,year:Number(day.slice(0,4)),allocated_days:10,approved_days:0,pending_days:0,available_days:10}]});
    if(path==='/directory')return route.fulfill({json:[{id:21,employee_id:'SYN-21',full_name:'Synthetic team member',manager_user_id:2}]});
    if(path==='/managers')return route.fulfill({json:[{user_id:2,employee_id:20,full_name:'Synthetic manager'}]});
    if(path==='/requests'&&method==='POST'){requests=[{id:7,employee_id:20,...req.postDataJSON(),days:1,status:'Pending',version:1}];return route.fulfill({status:201,json:requests[0]});}
    if(path==='/requests')return route.fulfill({json:requests});
    if(path.startsWith('/requests/')&&method==='PATCH'){requests[0]={...requests[0],status:req.postDataJSON().status,version:2};return route.fulfill({json:requests[0]});}
    return route.fulfill({status:404,json:{detail:'Synthetic route unavailable'}});
  });
}

test('Attendance and Leave employee self service on mobile',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await attendanceFixture(page,'employee');
  await page.goto(base+'/app/attendance-leave');
  await expect(page.getByRole('heading',{name:'Attendance & Leave',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Check in',exact:true}).click();
  await expect(page.getByText('Checked in successfully.')).toBeVisible();
  await page.getByRole('button',{name:'Check out',exact:true}).click();
  await expect(page.getByText('Checked out successfully.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Check in',exact:true})).toBeDisabled();
  await expect(page.getByRole('region',{name:'Daily attendance activity'}).getByText('1 recorded · 1 completed')).toBeVisible();
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await page.getByLabel('Leave type',{exact:true}).selectOption('1');
  await page.getByRole('button',{name:'Submit leave request'}).click();
  await expect(page.getByText('Leave request submitted.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Approve leave'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'HR setup'})).toHaveCount(0);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Cancel request'}).click();
  await expect(page.locator('.attendance-leave .status-pill')).toHaveText('Cancelled');
  await page.getByRole('button',{name:'Leave balances',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Leave balances'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('Attendance and Leave assigned manager approval and HR setup visibility',async({page})=>{
  await attendanceFixture(page,'manager');
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await expect(page.getByText('Synthetic team member · Annual leave',{exact:true})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Approve leave'}).click();
  await expect(page.locator('.attendance-leave .status-pill')).toHaveText('Approved');
  await expect(page.getByRole('button',{name:'HR setup'})).toHaveCount(0);
});

test('Attendance and Leave HR configuration is visible only in HR workspace',async({page})=>{
  await attendanceFixture(page,'hr');
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'HR setup',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Leave types',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Configure leave allocation'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Reporting links'})).toBeVisible();
});


test('Attendance leave shows HR setup guidance for unconfigured organization',async({page})=>{
  await attendanceFixture(page,'employee',{configured:false});
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await expect(page.getByText('No leave types have been configured.',{exact:false})).toBeVisible();
  await expect(page.getByLabel('Leave type',{exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Submit leave request'})).toBeDisabled();
  await page.getByRole('button',{name:'View leave balances'}).click();
  await expect(page.getByRole('heading',{name:'Leave balances'})).toBeVisible();
});

test('Attendance leave prevents an earlier or cross-year end date',async({page})=>{
  await attendanceFixture(page,'employee');
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await page.getByLabel('Leave type',{exact:true}).selectOption('1');
  const start=new Date().toISOString().slice(0,10);
  await page.getByLabel('End date',{exact:true}).fill((Number(start.slice(0,4))-1)+'-12-31');
  await expect(page.getByText('End date must not precede start date.',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Submit leave request'})).toBeDisabled();
  await page.getByLabel('End date',{exact:true}).fill((Number(start.slice(0,4))+1)+'-01-01');
  await expect(page.getByRole('button',{name:'Submit leave request'})).toBeDisabled();
  await page.getByLabel('End date',{exact:true}).fill(start);
  await expect(page.getByRole('button',{name:'Submit leave request'})).toBeEnabled();
});

async function policyFixture(page,role) {
  await loginFixture(page,role);
  const day=new Date().toISOString().slice(0,10);
  const policies=[{id:1,code:'WORKPLACE',revision:1,title:'Workplace conduct',category:'Conduct',body:'Read the synthetic conduct policy.',status:'Published',due_date:day,published_at:day+'T01:00:00Z',acknowledged_at:null}];
  await page.route('**/api/compliance/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.split('/compliance')[1],method=req.method();
    if(path==='/access')return route.fulfill({json:{role,can_manage:role==='hr',can_acknowledge:true}});
    if(path==='/policies'&&method==='POST'){policies.unshift({id:2,revision:1,...req.postDataJSON(),status:'Draft',published_at:null,acknowledged_at:null});return route.fulfill({status:201,json:policies[0]});}
    if(path==='/summary')return route.fulfill({json:{total:policies.length,draft:policies.filter(p=>p.status==='Draft').length,published:policies.filter(p=>p.status==='Published').length,archived:policies.filter(p=>p.status==='Archived').length}});
    if(path==='/policies')return route.fulfill({json:policies});
    if(path.endsWith('/acknowledge')){policies[0].acknowledged_at=day+'T02:00:00Z';return route.fulfill({status:201,json:{policy_id:1,acknowledged_at:policies[0].acknowledged_at}});}
    if(path.endsWith('/coverage'))return route.fulfill({json:{scope:'current_active_linked',eligible:2,acknowledged:1,pending:1,overdue:0,records:[{employee_id:'SYN-1',name:'Synthetic employee',acknowledged_at:day+'T02:00:00Z'}]}});
    if(method==='PATCH'){policies[0].status='Published';policies[0].published_at=day+'T01:00:00Z';return route.fulfill({json:policies[0]});}
    return route.fulfill({status:404,json:{detail:'Synthetic policy route unavailable'}});
  });
}

test('Compliance employee can read and explicitly acknowledge a policy on mobile',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await policyFixture(page,'employee');
  await page.goto(base+'/app/compliance');
  await expect(page.getByRole('heading',{name:'Compliance & Policies',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Open Workplace conduct revision 1'}).click();
  await expect(page.getByText('Read the synthetic conduct policy.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Acknowledge policy'})).toBeDisabled();
  await page.getByLabel('I confirm I have read this policy revision.').check();
  await page.getByRole('button',{name:'Acknowledge policy'}).click();
  await expect(page.getByText('Policy acknowledgement recorded.')).toBeVisible();
  await expect(page.getByText('Acknowledged on',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Create policy'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Acknowledgement tracking'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('Compliance HR publishes a draft and tracks acknowledgements',async({page})=>{
  await policyFixture(page,'hr');
  await page.goto(base+'/app/compliance');
  await page.getByRole('button',{name:'Create policy',exact:true}).click();
  await page.getByLabel('Policy code').fill('HANDBOOK');
  await page.getByLabel('Policy title').fill('Employee handbook');
  await page.getByLabel('Category',{exact:true}).fill('HR');
  await page.getByLabel('Policy text').fill('Synthetic approved handbook content.');
  await page.getByRole('button',{name:'Save policy draft'}).click();
  await expect(page.getByText('Policy draft created.')).toBeVisible();
  await page.getByRole('button',{name:'Open Employee handbook revision 1'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Publish policy'}).click();
  await expect(page.getByText('Policy published.')).toBeVisible();
  await expect(page.getByRole('region',{name:'Acknowledgement tracking'}).getByText('Synthetic employee')).toBeVisible();
});

async function pulseFixture(page,role){
  await loginFixture(page,role);
  const day=new Date().toISOString().slice(0,10);
  const questions=[['clarity','I understand what is expected of me at work.'],['workload','My workload is manageable.'],['support','I receive the support I need to do my work.'],['belonging','I feel respected and included at work.'],['growth','I have opportunities to learn and grow.']].map(([key,label])=>({key,label}));
  const surveys=[{id:1,title:'December pulse',description:'Voluntary synthetic survey',deadline:day,status:'Open',eligible:true,submitted:false,can_submit:true,question_set:1}];
  await page.route('**/api/pulse/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.split('/pulse')[1],method=req.method();
    if(path==='/access')return route.fulfill({json:{role,can_manage:role==='hr',linked:true,minimum_responses:5,questions}});
    if(path==='/surveys'&&method==='POST'){surveys.unshift({id:2,...req.postDataJSON(),status:'Draft',eligible:false,submitted:false,can_submit:false});return route.fulfill({status:201,json:surveys[0]});}
    if(path==='/surveys')return route.fulfill({json:surveys});
    if(path.endsWith('/respond')){surveys[0].submitted=true;surveys[0].can_submit=false;return route.fulfill({status:201,json:{submitted:true}});}
    if(path.endsWith('/results'))return route.fulfill({json:{status:'available',minimum_responses:5,eligible_count:10,response_count:5,response_rate:50,questions:questions.map(q=>({...q,average:4.2}))}});
    if(method==='PATCH'){surveys[0].status=req.postDataJSON().action==='open'?'Open':'Closed';surveys[0].can_submit=surveys[0].status==='Open';return route.fulfill({json:surveys[0]});}
    return route.fulfill({status:404,json:{detail:'Synthetic pulse route unavailable'}});
  });
  return questions;
}

test('Pulse employee can submit all required confidential ratings on mobile',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  const questions=await pulseFixture(page,'employee');
  await page.goto(base+'/app/pulse');
  await expect(page.getByRole('heading',{name:'Pulse & Surveys',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Open December pulse'}).click();
  await expect(page.getByRole('button',{name:'Submit feedback'})).toBeDisabled();
  for(const q of questions)await page.getByLabel(q.label,{exact:true}).selectOption('4');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Submit feedback'}).click();
  await expect(page.getByText('Survey response submitted.')).toBeVisible();
  await expect(page.getByText('Your response has been submitted.',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Create survey'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Aggregate results'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('Pulse HR creates, launches and closes survey before aggregate results',async({page})=>{
  await pulseFixture(page,'hr');
  await page.goto(base+'/app/pulse');
  await page.getByRole('button',{name:'Create survey'}).click();
  await page.getByLabel('Survey title').fill('New pulse');
  await page.getByRole('button',{name:'Save survey draft'}).click();
  await expect(page.getByText('Survey draft created.')).toBeVisible();
  await page.getByRole('button',{name:'Open New pulse'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Launch survey'}).click();
  await expect(page.getByText('Survey opened.')).toBeVisible();
  await expect(page.getByRole('region',{name:'Aggregate results'})).toHaveCount(0);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Close survey',exact:true}).click();
  await expect(page.getByText('Survey closed.')).toBeVisible();
  const report=page.getByRole('region',{name:'Aggregate results'});
  await expect(report.getByText('50%',{exact:true})).toBeVisible();
  await expect(report.getByText('4.20 / 5',{exact:true})).toHaveCount(5);
});


const v16Analytics = {
  total_employees: 3, active_rate: 100, average_tenure_months: 12,
  recent_joiners_90_days: 0, department_breakdown: {Operations: 2, Finance: 1},
  tenure_distribution: {'1–2 yr': 3}, lifecycle: {recorded_exits: 0, status_breakdown: {Active: 3}},
  data_quality: {email: 0}, recruitment: {funnel_intelligence: {stage_reach: {Applied: 9}}},
};

test('V16 HR builds and downloads only selected aggregate rows on mobile', async ({page}) => {
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/analytics/summary', route => route.fulfill({json:v16Analytics}));
  await page.goto(base+'/app/analytics');
  const report = page.getByRole('region',{name:'Workforce report builder'});
  await expect(report).toBeVisible();
  await report.getByRole('button',{name:'Clear selection'}).click();
  await expect(report.getByRole('button',{name:'Download CSV'})).toBeDisabled();
  await report.getByRole('checkbox',{name:'Department breakdown'}).check();
  await expect(report.getByRole('status')).toHaveText('2 report rows selected');
  const preview = report.getByRole('region',{name:'Report preview'});
  await expect(preview.getByText('Operations',{exact:true})).toBeVisible();
  await expect(preview.getByText('Applied',{exact:true})).toHaveCount(0);
  const pending = page.waitForEvent('download');
  await report.getByRole('button',{name:'Download CSV'}).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/^humavelios-workforce-report-\d{4}-\d{2}-\d{2}\.csv$/);
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('"Department breakdown","Operations",2,"employees"');
  expect(csv).not.toContain('Applied');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V16 manager reporting cannot select recruitment and employee cannot open analytics', async ({page}) => {
  await loginFixture(page,'manager');
  await page.route('**/api/analytics/summary', route => route.fulfill({json:v16Analytics}));
  await page.goto(base+'/app/analytics');
  const report = page.getByRole('region',{name:'Workforce report builder'});
  await expect(report.getByText('Direct reports only.',{exact:false})).toBeVisible();
  await expect(report.getByRole('checkbox',{name:'Hiring funnel reach'})).toHaveCount(0);
  await report.getByRole('button',{name:'Select all'}).click();
  await expect(report.getByRole('region',{name:'Report preview'}).getByText('Applied',{exact:true})).toHaveCount(0);
  await page.unroute('**/api/**');
  await loginFixture(page,'employee');
  await page.goto(base+'/app/analytics');
  await expect(page.getByRole('heading',{name:'Access restricted'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Workforce report builder'})).toHaveCount(0);
});


test('V17 HR models month-by-month headcount, target gap and invalid exits on mobile', async ({page}) => {
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/analytics/summary', route => route.fulfill({json:{...v16Analytics,total_employees:12,active_employees:10}}));
  await page.goto(base+'/app/analytics');
  const planner=page.getByRole('region',{name:'Workforce scenario planning'});
  await expect(planner.getByText('Current active headcount:',{exact:false})).toContainText('10');
  await planner.getByLabel('Planning horizon').selectOption('3');
  await planner.getByLabel('Planned hires per month').fill('2');
  await planner.getByLabel('Planned exits per month').fill('1');
  await planner.getByLabel('Target active headcount (optional)').fill('15');
  const summary=planner.getByRole('status',{name:'Scenario summary'});
  await expect(summary.getByText('13',{exact:true})).toBeVisible();
  await expect(summary.getByText('-2',{exact:true})).toBeVisible();
  const projection=planner.getByRole('region',{name:'Monthly headcount projection'});
  await expect(projection.getByRole('row')).toHaveCount(4);
  await expect(projection.getByRole('row',{name:'Month 3 12 2 1 13'})).toBeVisible();
  await planner.getByLabel('Planned hires per month').fill('0');
  await planner.getByLabel('Planned exits per month').fill('6');
  await expect(planner.getByRole('alert')).toHaveText('Month 2: planned exits exceed the available headcount.');
  await expect(projection).toHaveCount(0);
  await planner.getByRole('button',{name:'Reset scenario'}).click();
  await expect(planner.getByLabel('Planning horizon')).toHaveValue('6');
  await expect(planner.getByLabel('Target active headcount (optional)')).toHaveValue('');
  await expect(projection.getByRole('row')).toHaveCount(7);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V17 manager uses exact scoped zero baseline and employee cannot access planning', async ({page}) => {
  await loginFixture(page,'manager');
  await page.route('**/api/analytics/summary',route=>route.fulfill({json:{total_employees:0,active_employees:0}}));
  await page.goto(base+'/app/analytics');
  const planner=page.getByRole('region',{name:'Workforce scenario planning'});
  await expect(planner.getByText('Direct reports only.',{exact:false})).toBeVisible();
  await expect(planner.getByText('Current active headcount:',{exact:false})).toContainText('0');
  await planner.getByLabel('Planned hires per month').fill('2');
  await expect(planner.getByRole('status',{name:'Scenario summary'}).getByText('12',{exact:true})).toHaveCount(2);
  await page.unroute('**/api/**');
  await loginFixture(page,'employee');
  await page.goto(base+'/app/analytics');
  await expect(page.getByRole('heading',{name:'Access restricted'})).toBeVisible();
  await expect(planner).toHaveCount(0);
});

for (const stage of ['Interview', 'Offer']) {
  test('V18 interview scorecards are stage-bound and preserve candidate stage: ' + stage, async ({page}) => {
    await page.setViewportSize({width:375,height:900});
    await loginFixture(page,'hr');
    const candidate={id:1,candidate_id:'SYN-SCORE-1',full_name:'Synthetic interview candidate',email:'candidate@example.com',role:'Analyst',department:'Operations',source:'Direct',stage,applied_date:'2026-12-01',updated_at:'2026-12-01T00:00:00'};
    const records=[];
    let submissions=0;
    await page.route('**/api/candidates**', async route=>{
      const req=route.request();
      const url=new URL(req.url());
      if(url.pathname.endsWith('/interview-scorecards')) {
        if(req.method()==='POST') {
          submissions++;
          const payload=req.postDataJSON();
          expect(payload).toEqual({round_number:1,role_knowledge:4,problem_solving:0,communication:0,practical_demonstration:0,evidence:'Synthetic observed job-related evidence.'});
          records.unshift({id:1,round_number:1,rubric_version:1,ratings:{role_knowledge:4,problem_solving:0,communication:0,practical_demonstration:0},evidence:payload.evidence,reviewer:'hr@example.com',own_review:true,created_at:'2026-12-01T00:00:00Z'});
          return route.fulfill({status:201,json:records[0]});
        }
        return route.fulfill({json:{records,has_more:false,can_submit:stage==='Interview',own_rounds:records.map(r=>r.round_number)}});
      }
      expect(req.method()).toBe('GET');
      return route.fulfill({json:[candidate]});
    });
    await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:1,open_pipeline:1,hired_candidates:0,hire_conversion_rate:0,stage_breakdown:{[stage]:1}}}));
    await page.goto(base+'/app/recruitment');
    await page.getByRole('button',{name:'Pipeline',exact:true}).click();
    await page.getByRole('button',{name:candidate.full_name,exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Candidate 360'});
    await dialog.getByRole('button',{name:'Interview scorecards'}).click();
    const panel=dialog.getByRole('region',{name:'Interview scorecard workspace'});
    await expect(panel.getByText('No scorecards recorded.')).toBeVisible();
    if(stage==='Interview') {
      await expect(panel.getByRole('button',{name:'Record scorecard'})).toBeDisabled();
      await panel.getByLabel('Interview round').selectOption('1');
      await panel.getByLabel('Role knowledge').selectOption('4');
      await panel.getByLabel('Job-related evidence').fill('Synthetic observed job-related evidence.');
      await panel.getByRole('button',{name:'Record scorecard'}).click();
      await expect(panel.getByText('Interview scorecard recorded.')).toBeVisible();
      await expect(panel.getByText('Round 1 · Your scorecard')).toBeVisible();
      await expect(panel.getByText('Synthetic observed job-related evidence.')).toBeVisible();
      await expect(panel.getByLabel('Interview round').locator('option[value="1"]')).toHaveCount(0);
      expect(submissions).toBe(1);
    } else {
      await expect(panel.getByText('New scorecards can only be recorded in the Interview stage.')).toBeVisible();
      await expect(panel.getByRole('button',{name:'Record scorecard'})).toHaveCount(0);
      expect(submissions).toBe(0);
    }
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await expect(page.getByLabel('Stage for '+candidate.full_name)).toHaveValue(stage);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  });
}


test('V19 saved report templates persist selection only and are scoped by account role', async ({page}) => {
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/analytics/summary', route=>route.fulfill({json:v16Analytics}));
  await page.goto(base+'/app/analytics');
  let report=page.getByRole('region',{name:'Workforce report builder'});
  await report.getByRole('button',{name:'Clear selection'}).click();
  await report.getByRole('checkbox',{name:'Department breakdown'}).check();
  await report.getByRole('checkbox',{name:'Hiring funnel reach'}).check();
  await report.getByLabel('Template name').fill('Monthly report');
  await report.getByRole('button',{name:'Save report template'}).click();
  await expect(report.getByText('Template saved on this browser.')).toBeVisible();
  const storage=await page.evaluate(()=>JSON.parse(localStorage.getItem('humavelios:report-templates:v1:hr:1')));
  expect(storage).toEqual([{name:'Monthly report',keys:['department','hiring']}]);
  await page.reload();
  report=page.getByRole('region',{name:'Workforce report builder'});
  await report.getByLabel('Saved template').selectOption('Monthly report');
  await report.getByRole('button',{name:'Apply template'}).click();
  await expect(report.getByRole('checkbox',{name:'Department breakdown'})).toBeChecked();
  await expect(report.getByRole('checkbox',{name:'Hiring funnel reach'})).toBeChecked();
  await expect(report.getByRole('checkbox',{name:'Workforce overview'})).not.toBeChecked();
  await expect(report.getByRole('status')).toHaveText('3 report rows selected');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'manager');
  await page.route('**/api/analytics/summary', route=>route.fulfill({json:v16Analytics}));
  await page.reload();
  await expect(report.getByLabel('Saved template').locator('option[value="Monthly report"]')).toHaveCount(0);
  await expect(report.getByRole('checkbox',{name:'Hiring funnel reach'})).toHaveCount(0);
  await loginFixture(page,'hr');
  await page.route('**/api/analytics/summary', route=>route.fulfill({json:v16Analytics}));
  await page.reload();
  await report.getByLabel('Saved template').selectOption('Monthly report');
  await report.getByRole('button',{name:'Remove template'}).click();
  await expect(report.getByLabel('Saved template').locator('option[value="Monthly report"]')).toHaveCount(0);
  await page.reload();
  await expect(report.getByLabel('Saved template').locator('option[value="Monthly report"]')).toHaveCount(0);
});


test('V20 onboarding cohort review filters real phase counts, protects employee view, and fits mobile', async ({page}) => {
  await page.setViewportSize({width:375,height:900});
  const fixture=[
    {...onboardingFixture[0],created_at:'2026-01-01T00:00:00',target_date_30:'2000-01-01',tasks:[{id:101,phase:'day_30',title:'Synthetic finished task',category:'General',due_day:30,is_completed:true},{id:102,phase:'day_30',title:'Synthetic pending task',category:'General',due_day:30,is_completed:false}]},
    {...onboardingFixture[0],id:2,employee_id:2,employee_name:'Synthetic second',created_at:'2026-02-01',tasks:[]}
  ];
  await loginFixture(page,'hr');
  await page.route('**/api/onboarding',route=>route.fulfill({json:fixture}));
  await page.route('**/api/employees/search',route=>route.fulfill({json:[]}));
  await page.goto(base+'/app/onboarding');
  const panel=page.getByRole('region',{name:'Onboarding cohort review'});
  await panel.getByRole('button',{name:'View cohort review'}).click();
  const table=panel.getByRole('region',{name:'Milestone completion by phase'});
  await expect(table.getByRole('row').nth(1)).toContainText('1 / 2 (50%)');
  await panel.getByLabel('Plan creation cohort').selectOption('2026-02');
  await expect(table.getByRole('row').nth(1)).toContainText('0 / 0 (not available)');
  await panel.getByLabel('Plan creation cohort').selectOption('2026-01');
  await expect(table.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText('1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'manager');
  await page.route('**/api/onboarding',route=>route.fulfill({json:[fixture[0]]}));
  await page.route('**/api/employees/search',route=>route.fulfill({json:[]}));
  await page.reload();
  await panel.getByRole('button',{name:'View cohort review'}).click();
  await expect(panel.getByText('Your authorized team only.',{exact:false})).toBeVisible();
  await expect(panel.getByLabel('Plan creation cohort').locator('option[value="2026-02"]')).toHaveCount(0);
  await loginFixture(page,'employee');
  await page.route('**/api/onboarding',route=>route.fulfill({json:[fixture[0]]}));
  await page.reload();
  await expect(page.getByRole('heading',{name:'My onboarding plan'})).toBeVisible();
  await expect(panel).toHaveCount(0);
});


test('V21 interview agenda uses server date filters and pagination without changing stages', async ({page}) => {
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const candidate=(id,name,date,stage='Interview')=>({id,candidate_id:'SYN-'+id,full_name:name,email:'synthetic'+id+'@example.com',role:'Analyst',department:'Operations',source:'Direct',stage,applied_date:'2026-12-01',interview_date:date,updated_at:'2026-12-01T00:00:00'});
  const scheduled=candidate(1,'Scheduled synthetic','2026-12-30T00:00:00');
  const unscheduled=candidate(2,'Unscheduled synthetic',null);
  const offer=candidate(3,'Offer synthetic',null,'Offer');
  let windows=[];
  await page.route('**/api/candidates**',async route=>{
    const url=new URL(route.request().url());
    const filter=url.searchParams.get('interview_window');
    expect(route.request().method()).toBe('GET');
    if(!filter)return route.fulfill({json:[offer,scheduled,unscheduled]});
    windows.push(filter);
    expect(url.searchParams.get('stage')).toBe('Interview');
    expect(url.searchParams.get('archived')).toBe('false');
    expect(url.searchParams.get('limit')).toBe('101');
    expect(url.searchParams.get('skip')).toBe('0');
    return route.fulfill({json:filter==='unscheduled'?[unscheduled]:filter==='upcoming'?[scheduled]:filter==='past'?[]:[scheduled,unscheduled]});
  });
  await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:3,open_pipeline:3,hired_candidates:0,hire_conversion_rate:0,stage_breakdown:{Interview:2,Offer:1}}}));
  await page.goto(base+'/app/recruitment');
  await page.getByRole('button',{name:'Interviews',exact:true}).click();
  const agenda=page.getByRole('region',{name:'Interview agenda'});
  await expect(agenda).toBeVisible();
  await expect(page.getByRole('button',{name:'Scheduled synthetic',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Offer synthetic',exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Candidate stage filter')).toBeDisabled();
  await agenda.getByLabel('Interview date filter').selectOption('unscheduled');
  await expect(page.getByText('Interview date not recorded',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Scheduled synthetic',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Next',exact:true})).toBeDisabled();
  await agenda.getByLabel('Interview date filter').selectOption('past');
  await expect(page.getByText('No interviews match these filters')).toBeVisible();
  await agenda.getByLabel('Interview date filter').selectOption('upcoming');
  await expect(page.getByText('Interview: 2026-12-30',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Scheduled synthetic',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Candidate 360'})).toBeVisible();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Table',exact:true}).click();
  await expect(page.getByRole('button',{name:'Offer synthetic',exact:true})).toBeVisible();
  await expect(page.getByLabel('Candidate stage filter')).toBeEnabled();
  expect(windows).toEqual(['all','unscheduled','past','upcoming']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V22 reporting review identifies ambiguous and circular lines and keeps manager view unchanged', async ({page})=>{
  await page.setViewportSize({width:375,height:900});
  const fixture=employeeFixture.slice(0,6).map((row,index)=>({...row,full_name:['Synthetic Alpha','Synthetic Beta','Duplicate name','Duplicate name','Synthetic Uncertain','Synthetic Root'][index],manager:['SYN-002','SYN-001','','','Duplicate name',''][index]}));
  await loginFixture(page,'hr');
  await page.route('**/api/employees/search',route=>route.fulfill({json:fixture}));
  await page.goto(base+'/app/employees');
  const panel=page.getByRole('region',{name:'Reporting line review'});
  await panel.getByRole('button',{name:'Review reporting lines'}).click();
  const results=panel.getByRole('region',{name:'Reporting review results'});
  await panel.getByLabel('Reporting review status').selectOption('cycle');
  await expect(results.getByRole('row')).toHaveCount(3);
  await panel.getByLabel('Reporting review status').selectOption('ambiguous');
  await expect(results.getByRole('row')).toHaveCount(2);
  await expect(results.getByText('2 possible matches')).toBeVisible();
  await results.getByRole('button',{name:'Review profile for Synthetic Uncertain (SYN-005)'}).click();
  const profile=page.getByRole('dialog',{name:'Synthetic Uncertain'});
  await expect(profile).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(profile).toBeHidden();
  const search=panel.getByLabel('Search reporting lines');
  await search.fill('no match');
  await expect(search).toHaveValue('no match');
  await expect(panel.getByText('No reporting lines match these filters.')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'manager');
  await page.route('**/api/employees/search',route=>route.fulfill({json:fixture.slice(0,1)}));
  await page.reload();
  await expect(page.getByRole('heading',{name:'My Team',exact:true})).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('V23 helpdesk SLA triage applies server filters and retains applied query on pagination', async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const row=(id,state)=>({id,title:'Synthetic ticket '+id,category:'General',priority:'High',status:'Submitted',version:1,assigned_to:null,sla:{state,due_at:'2026-12-15T00:00:00Z',escalation_required:state==='breached'}});
  const rows=[...Array.from({length:51},(_,i)=>row(100+i,'breached')),row(200,'due_soon')];
  await page.route('**/api/hr-operations/**',route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path.endsWith('/summary'))return route.fulfill({json:{total:52,by_status:{Submitted:52},scope:'all'}});
    if(path.endsWith('/intelligence'))return route.fulfill({json:{counts:{active:52,breached:51,due_soon:1,unassigned:52,escalations:51}}});
    if(path.endsWith('/assignees'))return route.fulfill({json:[]});
    if(path.endsWith('/requests')){
      const a=url.searchParams.get('attention'),offset=Number(url.searchParams.get('offset')||0);
      const list=(a?rows.filter(r=>r.sla.state===a):rows).slice().sort((a,b)=>url.searchParams.get('sort')==='oldest'?a.id-b.id:b.id-a.id);
      return route.fulfill({json:list.slice(offset,offset+50)});
    }
    if(path.endsWith('/comments'))return route.fulfill({json:[]});
    const id=Number(path.split('/').pop());
    return route.fulfill({json:{...rows.find(r=>r.id===id),description:'Synthetic details',events:[]}});
  });
  await page.goto(base+'/app/hr-operations');
  await expect(page.getByRole('button',{name:/Synthetic ticket 200/})).toBeVisible();
  await page.getByLabel('SLA attention').selectOption('breached');
  await page.getByLabel('Queue order').selectOption('oldest');
  const filtered=page.waitForRequest(req=>req.url().includes('/requests?')&&req.url().includes('attention=breached')&&req.url().includes('sort=oldest'));
  await page.getByRole('button',{name:'Apply filters',exact:true}).click();
  await filtered;
  await expect(page.getByRole('button',{name:/Synthetic ticket 100/})).toBeVisible();
  await expect(page.getByRole('button',{name:/Synthetic ticket 200/})).toHaveCount(0);
  // An unsubmitted draft must not replace the already applied filter when changing page.
  await page.getByLabel('SLA attention').selectOption('due_soon');
  const paged=page.waitForRequest(req=>req.url().includes('/requests?')&&req.url().includes('attention=breached')&&req.url().includes('offset=50'));
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await paged;
  await expect(page.getByRole('button',{name:/Synthetic ticket 150/})).toBeVisible();
  await expect(page.getByRole('button',{name:'Next',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:/Synthetic ticket 150/}).click();
  await expect(page.getByRole('region',{name:'Request details'})).toBeVisible();
  await page.getByRole('button',{name:'Apply filters',exact:true}).click();
  await expect(page.getByRole('button',{name:/Synthetic ticket 200/})).toBeVisible();
  await expect(page.getByText('Authorized requests · page 1')).toBeVisible();
  await page.getByRole('button',{name:'Clear queue filters'}).click();
  await expect(page.getByLabel('SLA attention')).toHaveValue('');
  await expect(page.getByLabel('Queue order')).toHaveValue('');
  await expect(page.getByRole('button',{name:/Synthetic ticket 200/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V24 work attention filters preserve applied scope and pagination',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  const make=(id,blocked,mine)=>({id,title:'Synthetic work '+id,kind:'Task',status:'Pending',priority:'High',owner_id:mine?1:2,version:1,blocked,timing:'due_soon',due_at:'2026-12-28T00:00:00Z',actions:[]});
  const rows=[...Array.from({length:51},(_,i)=>make(100+i,true,false)),make(200,false,true)];
  await page.route('**/api/hr-work/**',route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path.endsWith('/summary'))return route.fulfill({json:{active:52,my_inbox:1,blocked:51,due_soon:52,overdue:0}});
    if(path.endsWith('/items')){
      let result=rows;
      if(url.searchParams.get('mine')==='true')result=result.filter(r=>r.owner_id===1);
      if(url.searchParams.get('attention')==='blocked')result=result.filter(r=>r.blocked);
      if(url.searchParams.get('attention')==='clear')result=result.filter(r=>!r.blocked);
      if(url.searchParams.get('search'))result=result.filter(r=>r.title.includes(url.searchParams.get('search')));
      const offset=Number(url.searchParams.get('offset')||0);
      return route.fulfill({json:result.slice(offset,offset+Number(url.searchParams.get('limit')||50))});
    }
    const id=Number(path.split('/').pop());
    return route.fulfill({json:{...rows.find(r=>r.id===id),description:'Synthetic work details',events:[],prerequisites:[]}});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Approvals & Tasks',exact:true}).click();
  const panel=page.getByRole('region',{name:'Approvals and Tasks'});
  await expect(panel.getByRole('button',{name:/Synthetic work 200/})).toBeVisible();
  await panel.getByLabel('Scope',{exact:true}).selectOption('all');
  await panel.getByLabel('Work attention').selectOption('blocked');
  await panel.getByLabel('Search work titles').fill('Synthetic work');
  await panel.getByRole('button',{name:'Apply work filters'}).click();
  await expect(panel.getByRole('button',{name:/Synthetic work 100/})).toBeVisible();
  await expect(panel.getByRole('button',{name:/Synthetic work 200/})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:/Synthetic work 150/})).toHaveCount(0);
  await panel.getByLabel('Work attention').selectOption('clear');
  const request=page.waitForRequest(r=>r.url().includes('/items?')&&r.url().includes('attention=blocked')&&r.url().includes('offset=50'));
  await panel.getByRole('button',{name:'Next work items'}).click();
  await request;
  await expect(panel.getByRole('button',{name:/Synthetic work 150/})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Next work items'})).toBeDisabled();
  await panel.getByRole('button',{name:/Synthetic work 150/}).click();
  await expect(panel.getByText('Prerequisites are incomplete.')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Confirm decision'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Apply work filters'}).click();
  await expect(panel.getByRole('button',{name:/Synthetic work 200/})).toBeVisible();
  await panel.getByRole('button',{name:'Reset work filters'}).click();
  await expect(panel.getByLabel('Scope',{exact:true})).toHaveValue('mine');
  await expect(panel.getByLabel('Work attention')).toHaveValue('');
  await expect(panel.getByLabel('Search work titles')).toHaveValue('');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V25 HR exit readiness explains revoked documents and completion gates',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:[]}));
  const row={id:901,employee_id:1,status:'Review',version:3,ready:false,last_day:'2026-12-27',notice_date:'2026-11-27',notice_days:30,days_remaining:0,clearances:[],feedback:[],documents:[],events:[],readiness:{ready:false,pending_clearances:['Asset return'],missing_clearances:[],unexpected_clearances:[],letters:[{title:'Experience Certificate',state:'valid'},{title:'Relieving Letter',state:'invalid'}],last_day_reached:true,independent_reviewer:false,can_complete:false}};
  await page.route('**/api/hr-offboarding/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/owners'))return route.fulfill({json:[]});
    if(path.endsWith('/cases'))return route.fulfill({json:[row]});
    return route.fulfill({json:row});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Offboarding',exact:true}).click();
  await page.getByRole('button',{name:/Exit case #901/}).click();
  const evidence=page.getByRole('region',{name:'Exit readiness evidence'});
  await expect(evidence.getByText('Pending: Asset return')).toBeVisible();
  await expect(evidence.getByText('Relieving Letter · Linked version no longer valid')).toBeVisible();
  await expect(evidence.getByText('Experience Certificate · Valid issued version')).toBeVisible();
  await expect(evidence.getByText('Independent reviewer: Another HR reviewer required')).toBeVisible();
  await expect(page.getByRole('button',{name:'Approve exit completion'})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V26 candidate follow-up uses update age and leaves interview agenda independent',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const candidate=(id,name,stage,updated_at)=>({id,candidate_id:'SYN-'+id,full_name:name,email:'synthetic'+id+'@example.com',role:'Analyst',department:'Operations',source:'Direct',stage,applied_date:'2026-11-01',interview_date:null,updated_at});
  const old=candidate(1,'Older synthetic','Applied','2026-11-20T00:00:00');
  const recent=candidate(2,'Recent synthetic','Interview','2026-12-26T00:00:00');
  const closed=candidate(3,'Closed synthetic','Hired','2026-11-01T00:00:00');
  await page.route('**/api/candidates**',route=>{
    const url=new URL(route.request().url()),a=url.searchParams.get('last_update_days');
    if(a){
      expect(url.searchParams.get('skip')).toBe('0');
      expect(url.searchParams.get('archived')).toBe('false');
      expect(url.searchParams.has('interview_window')).toBe(false);
      return route.fulfill({json:[old]});
    }
    if(url.searchParams.get('interview_window'))return route.fulfill({json:[recent]});
    if(url.searchParams.get('archived')==='true')return route.fulfill({json:[]});
    return route.fulfill({json:[closed,recent,old]});
  });
  await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:3,open_pipeline:2,hired_candidates:1,hire_conversion_rate:33,stage_breakdown:{Applied:1,Interview:1,Hired:1}}}));
  await page.goto(base+'/app/recruitment');
  await expect(page.getByRole('button',{name:'Closed synthetic',exact:true})).toBeVisible();
  const query=page.waitForRequest(r=>r.url().includes('/candidates?')&&r.url().includes('last_update_days=14'));
  await page.getByLabel('Follow-up review',{exact:true}).selectOption('14');
  await query;
  await expect(page.getByRole('region',{name:'Candidate follow-up review'})).toBeVisible();
  await expect(page.getByText('Last recorded update: 2026-11-20')).toBeVisible();
  await expect(page.getByRole('button',{name:'Closed synthetic',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Pipeline',exact:true}).click();
  await expect(page.getByRole('button',{name:'Older synthetic',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Interviews',exact:true}).click();
  await expect(page.getByRole('region',{name:'Interview agenda'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Candidate follow-up review'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Recent synthetic',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Table',exact:true}).click();
  await expect(page.getByLabel('Follow-up review',{exact:true})).toHaveValue('');
  await expect(page.getByRole('button',{name:'Closed synthetic',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Archived candidates'}).click();
  await expect(page.getByLabel('Follow-up review',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V27 Document Centre filters authorized issued letters without exposing HR controls',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  const docs=[{id:41,title:'Offer Letter',version:1,status:'Issued',employee_id:1},{id:42,title:'Experience Certificate',version:2,status:'Issued',employee_id:1}];
  await page.route('**/api/hr-documents**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('/hr-documents')){
      const kind=url.searchParams.get('kind'),id=url.searchParams.get('document_id');
      expect(url.searchParams.has('employee_id')).toBe(false);
      expect(url.searchParams.has('status')).toBe(false);
      return route.fulfill({json:docs.filter(d=>(!kind||d.title===kind)&&(!id||String(d.id)===id))});
    }
    return route.fulfill({json:{...docs[0],versions:[],events:[]}});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Document Centre',exact:true}).click();
  const panel=page.getByRole('region',{name:'Document Centre'});
  await expect(panel.getByRole('button',{name:/Experience Certificate/})).toBeVisible();
  await expect(panel.getByLabel('Employee record filter')).toHaveCount(0);
  await expect(panel.getByLabel('Document status filter')).toHaveCount(0);
  await panel.getByLabel('Document type filter').selectOption('Offer Letter');
  await panel.getByLabel('Document ID filter').fill('41');
  await panel.getByRole('button',{name:'Apply document filters'}).click();
  await expect(panel.getByRole('button',{name:/Experience Certificate/})).toHaveCount(0);
  await panel.getByRole('button',{name:/Offer Letter/}).click();
  await expect(page.getByRole('region',{name:'Document details'})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Revoke document'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Reset document filters'}).click();
  await expect(panel.getByRole('button',{name:/Experience Certificate/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test('V28 recorded skills inventory counts active records and is HR/admin only',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  const fixture=employeeFixture.slice(0,4).map((row,i)=>({...row,full_name:['Synthetic Skill One','Synthetic Skill Two','Synthetic No Skills','Synthetic Inactive'][i],department:['HR','IT','HR','IT'][i],is_active:i!==3,skills:['Excel, excel; People Ops','EXCEL; SQL','N/A','Rust'][i]}));
  await loginFixture(page,'hr');
  await page.route('**/api/employees/search',route=>route.fulfill({json:fixture}));
  await page.goto(base+'/app/employees');
  const panel=page.getByRole('region',{name:'Recorded skills inventory'});
  await panel.getByRole('button',{name:'Review recorded skills'}).click();
  const counts=panel.getByRole('region',{name:'Skill counts'});
  await expect(counts.getByRole('row')).toHaveCount(4);
  await expect(counts.getByRole('button',{name:'Rust',exact:true})).toHaveCount(0);
  await panel.getByLabel('Search recorded skills').fill('excel');
  await expect(counts.getByRole('row')).toHaveCount(2);
  await expect(counts.getByRole('row').nth(1).getByText('2',{exact:true})).toBeVisible();
  await counts.getByRole('button',{name:'Excel',exact:true}).click();
  const people=panel.getByRole('region',{name:'Employees with selected skill'});
  await expect(people.getByRole('button',{name:/Synthetic Skill One/})).toBeVisible();
  await expect(people.getByRole('button',{name:/Synthetic Skill Two/})).toBeVisible();
  await panel.getByLabel('Skills department').selectOption('HR');
  await expect(counts.getByRole('row').nth(1).getByText('1',{exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'No skills recorded (1)'}).click();
  await people.getByRole('button',{name:/Synthetic No Skills/}).click();
  await expect(page.getByRole('dialog',{name:'Synthetic No Skills'})).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'manager');
  await page.route('**/api/employees/search',route=>route.fulfill({json:fixture.slice(0,1)}));
  await page.reload();
  await expect(page.getByRole('heading',{name:'My Team',exact:true})).toBeVisible();
  await expect(panel).toHaveCount(0);
});


test('V29 leave preview reports available days and overlap without reserving leave',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await attendanceFixture(page,'employee');
  const day=new Date(),next=new Date(day.getTime()+86400000);
  if(next.getUTCFullYear()!==day.getUTCFullYear()||next.getUTCMonth()===11&&next.getUTCDate()===31)next.setUTCDate(1),next.setUTCMonth(0),next.setUTCFullYear(day.getUTCFullYear()+1);
  const end=new Date(next.getTime()+86400000),startText=next.toISOString().slice(0,10),endText=end.toISOString().slice(0,10);
  await page.route('**/api/attendance-leave/requests/preview?**',route=>{
    const url=new URL(route.request().url());
    expect(route.request().method()).toBe('GET');
    expect(url.searchParams.has('employee_id')).toBe(false);
    const start=url.searchParams.get('start_date'),finish=url.searchParams.get('end_date');
    const days=(Date.parse(finish)-Date.parse(start))/86400000+1;
    return route.fulfill({json:{requested_days:days,year:Number(start.slice(0,4)),balance:{allocated_days:3,pending_days:1,approved_days:1,available_days:1},overlap:days===1,can_submit:false}});
  });
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await page.getByLabel('Leave type',{exact:true}).selectOption('1');
  const panel=page.getByRole('region',{name:'Leave request preview'});
  await expect(panel.getByText('Overlaps an existing pending or approved leave request.')).toBeVisible();
  await page.getByLabel('Start date',{exact:true}).fill(startText);
  await page.getByLabel('End date',{exact:true}).fill(endText);
  await expect(panel.getByText('Insufficient recorded available days.')).toBeVisible();
  await expect(panel.getByText('2 calendar day(s) requested',{exact:false})).toBeVisible();
  await expect(page.getByText('No leave requests in your scope.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Submit leave request'})).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V30 HR policy acknowledgement tracking filters the scoped audience before pagination',async({page})=>{
  await policyFixture(page,'hr');
  const requested=[];
  await page.route('**/api/compliance/policies/*/coverage?*',async route=>{
    const url=new URL(route.request().url());requested.push(Object.fromEntries(url.searchParams));
    const pending={employee_id:'SYN-2',name:'Synthetic pending person',acknowledged_at:null};
    const done={employee_id:'SYN-1',name:'Synthetic acknowledged person',acknowledged_at:'2026-01-04T01:00:00Z'};
    let records=[pending,done];
    if(url.searchParams.get('receipt_status')==='pending')records=[pending];
    if(url.searchParams.get('receipt_status')==='acknowledged')records=[done];
    if(url.searchParams.has('employee_code'))records=records.filter(r=>r.employee_id===url.searchParams.get('employee_code'));
    await route.fulfill({json:{scope:'current_active_linked',eligible:2,acknowledged:1,pending:1,overdue:0,records}});
  });
  await page.goto(base+'/app/compliance');
  await page.getByRole('button',{name:'Open Workplace conduct revision 1'}).click();
  const tracking=page.getByRole('region',{name:'Acknowledgement tracking'});
  await expect(tracking.getByText('Synthetic acknowledged person')).toBeVisible();
  await tracking.getByLabel('Receipt status').selectOption('pending');
  await expect(tracking.getByText('Synthetic acknowledged person')).toHaveCount(0);
  await expect(tracking.getByText('Synthetic pending person')).toBeVisible();
  await tracking.getByLabel('Employee code').fill('SYN-1');
  await tracking.getByRole('button',{name:'Find employee'}).click();
  await expect(tracking.getByText('No records match these tracking filters on this page.')).toBeVisible();
  expect(requested.some(q=>q.receipt_status==='pending'&&q.employee_code==='SYN-1'&&q.offset==='0')).toBeTruthy();
  await tracking.getByRole('button',{name:'Clear tracking filters'}).click();
  await expect(tracking.getByText('Synthetic acknowledged person')).toBeVisible();
});

test('V31 pulse survey filters are personal and reset pagination',async({page})=>{
  await pulseFixture(page,'employee');
  const day=new Date().toISOString().slice(0,10);
  const requests=[];
  await page.route('**/api/pulse/surveys?*',async route=>{
    const url=new URL(route.request().url());requests.push(Object.fromEntries(url.searchParams));
    let rows=[
      {id:1,title:'Available pulse',deadline:day,status:'Open',eligible:true,submitted:false,can_submit:true,question_set:1},
      {id:2,title:'Finished pulse',deadline:day,status:'Closed',eligible:true,submitted:true,can_submit:false,question_set:1}
    ];
    if(url.searchParams.has('status'))rows=rows.filter(s=>s.status===url.searchParams.get('status'));
    if(url.searchParams.get('my_response')==='actionable')rows=rows.filter(s=>s.can_submit);
    if(url.searchParams.get('my_response')==='submitted')rows=rows.filter(s=>s.submitted);
    await route.fulfill({json:rows});
  });
  await page.goto(base+'/app/pulse');
  await expect(page.getByRole('button',{name:'Open Available pulse'})).toBeVisible();
  await page.getByLabel('My response').selectOption('actionable');
  await expect(page.getByRole('button',{name:'Open Finished pulse'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Open Available pulse'})).toBeVisible();
  await page.getByLabel('Survey status').selectOption('Closed');
  await expect(page.getByText('No surveys match these filters.')).toBeVisible();
  await page.getByLabel('My response').selectOption('submitted');
  await expect(page.getByRole('button',{name:'Open Finished pulse'})).toBeVisible();
  expect(requests.some(q=>q.status==='Closed'&&q.my_response==='submitted'&&q.offset==='0')).toBeTruthy();
  await expect(page.getByRole('region',{name:'Aggregate results'})).toHaveCount(0);
});

test('V32 slower goal search cannot overwrite a newer scoped result',async({page})=>{
  await goalsFixture(page,'hr');
  let releaseOld,oldStarted=false,oldSettled=false;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;});
  await page.route('**/api/goals?*',async route=>{
    const url=new URL(route.request().url());
    const term=url.searchParams.get('search');
    if(term==='older'){
      oldStarted=true;
      await oldGate;
      try{await route.fulfill({json:[{...v71Goal,id:702,title:'Older synthetic result'}]});}catch{/* Request intentionally cancelled. */}
      oldSettled=true;
      return;
    }
    if(term==='newer')return route.fulfill({json:[{...v71Goal,id:703,title:'Newer synthetic result'}]});
    return route.fallback();
  });
  await page.goto(base+'/app/goals');
  await expect(page.getByRole('button',{name:'Synthetic performance goal',exact:true})).toBeVisible();
  const search=page.getByLabel('Search goals');
  await search.fill('older');
  await expect.poll(()=>oldStarted).toBe(true);
  await search.fill('newer');
  await expect(page.getByRole('button',{name:'Newer synthetic result',exact:true})).toBeVisible();
  releaseOld();
  await expect.poll(()=>oldSettled).toBe(true);
  await expect(page.getByRole('button',{name:'Newer synthetic result',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Older synthetic result',exact:true})).toHaveCount(0);
});

test('V33 analytics retry recovers and refresh retains the selected report configuration',async({page})=>{
  await loginFixture(page,'hr');
  let mode='error';
  await page.route('**/api/analytics/summary',route=>mode==='error'?route.fulfill({status:503,json:{detail:'Synthetic analytics unavailable'}}):route.fulfill({json:{...v16Analytics,total_employees:mode==='updated'?4:3}}));
  await page.goto(base+'/app/analytics');
  await expect(page.getByRole('button',{name:'Retry analytics'})).toBeVisible();
  mode='ready';
  await page.getByRole('button',{name:'Retry analytics'}).click();
  const report=page.getByRole('region',{name:'Workforce report builder'});
  await expect(report).toBeVisible();
  await report.getByRole('button',{name:'Clear selection'}).click();
  await report.getByRole('checkbox',{name:'Department breakdown'}).check();
  mode='error';
  await page.getByRole('button',{name:'Refresh analytics',exact:true}).click();
  await expect(page.getByText('Showing the last successfully loaded analytics.',{exact:false})).toBeVisible();
  await expect(report.getByRole('checkbox',{name:'Department breakdown'})).toBeChecked();
  mode='updated';
  await page.getByRole('button',{name:'Refresh analytics',exact:true}).click();
  const total=page.locator('.app-kpi-card').filter({has:page.getByText('Total Employees',{exact:true})});
  await expect(total.locator('.kpi-tile-value')).toHaveText('4');
  await expect(report.getByRole('checkbox',{name:'Department breakdown'})).toBeChecked();
  await expect(page.getByText('Showing the last successfully loaded analytics.',{exact:false})).toHaveCount(0);
});

test('V34 milestone attention list drills into authorized onboarding plans',async({page})=>{
  await loginFixture(page,'manager');
  const fixture=[
    {...onboardingFixture[0],id:1,employee_id:1,employee_name:'Synthetic completed',created_at:'2026-01-01',target_date_30:'2000-01-01',tasks:[{id:10,phase:'day_30',title:'Finished phase task',category:'General',due_day:30,is_completed:true}]},
    {...onboardingFixture[0],id:2,employee_id:2,employee_name:'Synthetic overdue',created_at:'2026-02-01',target_date_30:'2000-01-01',tasks:[{id:11,phase:'day_30',title:'Pending phase task',category:'General',due_day:30,is_completed:false}]}
  ];
  await page.route('**/api/onboarding',route=>route.fulfill({json:fixture}));
  await page.route('**/api/employees/search',route=>route.fulfill({json:[]}));
  await page.goto(base+'/app/onboarding');
  const panel=page.getByRole('region',{name:'Onboarding cohort review'});
  await panel.getByRole('button',{name:'View cohort review'}).click();
  await panel.getByRole('button',{name:'Review milestone attention list'}).click();
  const attention=panel.getByRole('region',{name:'Milestone attention list'});
  await expect(attention.getByRole('button',{name:'Review onboarding for Synthetic overdue'})).toBeVisible();
  await expect(attention.getByRole('button',{name:'Review onboarding for Synthetic completed'})).toHaveCount(0);
  await attention.getByRole('button',{name:'Review onboarding for Synthetic overdue'}).click();
  await expect(page.getByRole('button',{name:'View onboarding for Synthetic overdue',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('Pending phase task',{exact:true})).toBeVisible();
  await panel.getByLabel('Plan creation cohort').selectOption('2026-01');
  await expect(attention.getByText('No plans match this milestone reason.')).toBeVisible();
  await attention.getByLabel('Milestone phase').selectOption('day_60');
  await attention.getByLabel('Attention reason').selectOption('noTasks');
  await expect(attention.getByRole('button',{name:'Review onboarding for Synthetic completed'})).toBeVisible();
});

test('V35 personal verified payments use applied payroll period filters before paging',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'employee');
  const requests=[];
  const all=Array.from({length:51},(_,i)=>({id:i+1,year:i===50?2026:2027,month:i===50?12:1,amount:'25000.09',currency:'INR',status:'Paid',payment_date:'2026-12-01',method:'BankTransfer'}));
  await page.route('**/api/payroll/**',route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:true}});
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:[],own_employee_id:7}});
    if(path.endsWith('/payslips'))return route.fulfill({json:[]});
    if(path.endsWith('/disbursements/mine')){
      const q=Object.fromEntries(url.searchParams);requests.push(q);
      return route.fulfill({json:all.filter(r=>(!q.year||r.year===Number(q.year))&&(!q.month||r.month===Number(q.month))).slice(Number(q.offset),Number(q.offset)+Number(q.limit))});
    }
    throw Error('Unexpected employee payroll route '+path);
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'My Payments',exact:true});
  await expect(panel.getByText('2027 / 01',{exact:true})).toHaveCount(50);
  await panel.getByRole('button',{name:'Next personal payments'}).click();
  await expect(panel.getByText('2026 / 12',{exact:true})).toBeVisible();
  await panel.getByLabel('Payroll year').fill('2026');
  await panel.getByLabel('Payroll month').selectOption('12');
  await panel.getByRole('button',{name:'Filter payments'}).click();
  await expect(panel.getByText('2026 / 12',{exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Previous personal payments'})).toBeDisabled();
  expect(requests.some(r=>r.year==='2026'&&r.month==='12'&&r.offset==='0')).toBeTruthy();
  await panel.getByRole('button',{name:'Clear payment filters'}).click();
  await expect(panel.getByText('2027 / 01',{exact:true})).toHaveCount(50);
  await expect(panel.getByRole('button',{name:'Next personal payments'})).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V36 payslip archive filters authorized statements without changing publication controls',async({page})=>{
  await loginFixture(page,'hr');
  const requests=[];
  const slips=[{...slipFixture,id:31,year:2026,month:12,status:'Published',can_publish:false},{...slipFixture,id:32,year:2027,month:1,status:'Generated',can_publish:true}];
  await page.route('**/api/payroll/**',route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','payslip.read'],own_employee_id:null}});
    if(path.endsWith('/payslips')){
      const q=Object.fromEntries(url.searchParams);requests.push(q);
      return route.fulfill({json:slips.filter(r=>(!q.year||r.year===Number(q.year))&&(!q.month||r.month===Number(q.month))&&(!q.status||r.status===q.status)).slice(Number(q.offset),Number(q.offset)+Number(q.limit))});
    }
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  const panel=page.getByRole('region',{name:'Payslip Centre',exact:true});
  await expect(panel.getByRole('button',{name:'Download PDF'})).toHaveCount(2);
  await panel.getByLabel('Statement year').fill('2027');
  await panel.getByLabel('Statement month').selectOption('1');
  await panel.getByLabel('Statement status').selectOption('Generated');
  await panel.getByRole('button',{name:'Filter statements'}).click();
  await expect(panel.getByText('2027 / 01 · INR',{exact:true})).toBeVisible();
  await expect(panel.getByText('2026 / 12 · INR',{exact:true})).toHaveCount(0);
  expect(requests.some(q=>q.year==='2027'&&q.month==='1'&&q.status==='Generated'&&q.offset==='0')).toBeTruthy();
  await panel.getByRole('button',{name:'Clear statement filters'}).click();
  await expect(panel.getByRole('button',{name:'Download PDF'})).toHaveCount(2);
});

test('V37 directory completeness identifies only active records and opens an existing profile',async({page})=>{
  const baseRecord={...employeeFixture[0],is_active:true,email:'synthetic@example.com',department:'Ops',designation:'Analyst',employment_type:'Full-Time',date_of_joining:'2026-01-01',location:'Office'};
  const rows=[{...baseRecord,id:1,employee_id:'SYN-001',full_name:'Synthetic complete'},{...baseRecord,id:2,employee_id:'SYN-002',full_name:'Synthetic missing',location:'',email:null},{...baseRecord,id:3,employee_id:'SYN-003',full_name:'Synthetic inactive',is_active:false,location:''}];
  await loginFixture(page,'hr');
  await page.route('**/api/employees/search',route=>route.fulfill({json:rows}));
  await page.goto(base+'/app/employees');
  const panel=page.getByRole('region',{name:'Employee record completeness'});
  await panel.getByRole('button',{name:'Review missing fields'}).click();
  await expect(panel.getByRole('button',{name:'Synthetic missing · SYN-002',exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Synthetic inactive · SYN-003',exact:true})).toHaveCount(0);
  await panel.getByLabel('Missing field').selectOption('department');
  await expect(panel.getByText('No active employee records match this missing-field filter.')).toBeVisible();
  await panel.getByLabel('Missing field').selectOption('email');
  await panel.getByRole('button',{name:'Synthetic missing · SYN-002',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Synthetic missing'})).toBeVisible();
  await page.getByRole('button',{name:'Close profile'}).click();
  await loginFixture(page,'manager');
  await page.route('**/api/employees/search',route=>route.fulfill({json:[rows[0]]}));
  await page.reload();
  await expect(page.getByRole('heading',{name:'My Team',exact:true})).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('V38 recruitment CSV preview rejects malformed files and shows ignored columns before import',async({page})=>{
  await loginFixture(page,'hr');
  let posts=0;
  await page.route('**/api/candidates**',route=>{
    if(route.request().method()==='POST'){posts++;return route.fulfill({json:{imported:1,failed:0,errors:[]}});}
    return route.fulfill({json:[]});
  });
  await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:0,open_pipeline:0,hired_candidates:0,hire_conversion_rate:0,stage_breakdown:{}}}));
  await page.goto(base+'/app/recruitment');
  const input=page.locator('input[type="file"]');
  await input.setInputFiles({name:'malformed.csv',mimeType:'text/csv',buffer:Buffer.from('full_name,email,role\nTest,x@example.com,Analyst')});
  await expect(page.getByText('CSV is missing required columns: department.')).toBeVisible();
  await expect(page.getByRole('dialog',{name:'CSV import preview'})).toHaveCount(0);
  await input.setInputFiles({name:'valid.csv',mimeType:'text/csv',buffer:Buffer.from('full_name,email,role,department,extra\n"Test, Candidate",x@example.com,Analyst,Ops,ignored')});
  const modal=page.getByRole('dialog',{name:'CSV import preview'});
  await expect(modal.getByText('Columns not imported: extra.')).toBeVisible();
  await expect(modal.getByText('Test, Candidate',{exact:false})).toBeVisible();
  expect(posts).toBe(0);
  await modal.getByRole('button',{name:'Cancel'}).click();
  await expect(modal).toHaveCount(0);
  expect(posts).toBe(0);
});

test('HR Action Centre combines queue, search and department filters', async ({page}) => {
  await loginFixture(page,'hr');
  await page.route('**/api/people-friction/action-centre', route=>route.fulfill({json:{
    as_of:'2026-12-12',summary:{active:3,unassigned:1,overdue:1,due_soon:1,escalations:1},briefing:['Synthetic briefing'],
    actions:[
      {id:'goal:1',title:'Review induction',department:'Operations',action:{status:'open'},deadline:'unscheduled'},
      {id:'goal:2',title:'Review payroll',department:'Finance',action:{status:'open',owner:'Synthetic coordinator'},deadline:'overdue'},
      {id:'goal:3',title:'Review roster',department:'Operations',action:{status:'open',owner:'Synthetic coordinator'},deadline:'due_soon'}
    ]
  }}));
  await page.goto(base+'/app/action-centre');
  await expect(page.getByText('3 of 3 active actions')).toBeVisible();
  await page.getByLabel('Department',{exact:true}).selectOption('Operations');
  await expect(page.getByText('2 of 3 active actions')).toBeVisible();
  await page.getByLabel('Action queue').selectOption('unscheduled');
  await expect(page.getByText('1 of 3 active actions')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Review induction'})).toBeVisible();
  await page.getByLabel('Search actions').fill('payroll');
  await expect(page.getByText('0 of 3 active actions')).toBeVisible();
  await page.getByRole('button',{name:'Clear action filters'}).click();
  await page.getByLabel('Search actions').fill('synthetic coordinator');
  await expect(page.getByText('2 of 3 active actions')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Review payroll'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Review roster'})).toBeVisible();
});

test('Business Impact comparison preserves missing values and permits refresh', async ({page}) => {
  await loginFixture(page,'hr');
  let calls=0;
  let refreshed=false;
  await page.route('**/api/people-friction/impact?*', route=>{
    calls++;
    return route.fulfill({json:{generated_at:'2026-12-12',measured:{active:1,marked_resolved:1,recorded_events:3,resolution_share:50},
      previous:{transitions:1,resolutions:2,reopenings:0,mean_action_hours:null,duration_samples:0},
      recent:{transitions:refreshed?5:3,resolutions:1,reopenings:0,mean_action_hours:24,duration_samples:1},
      departments:[],limitations:['Synthetic limitation']}});
  });
  await page.goto(base+'/app/impact');
  await expect(page.getByRole('row',{name:/Status transitions/}).getByRole('cell').last()).toHaveText('+2');
  await expect(page.getByRole('row',{name:/Resolution events/}).getByRole('cell').last()).toHaveText('-1');
  await expect(page.getByRole('row',{name:/Mean action hours/}).getByRole('cell').last()).toHaveText('Not available');
  await expect(page.getByRole('row',{name:/Reopenings/}).getByRole('cell').last()).toHaveText('0');
  const beforeRefresh=calls;
  refreshed=true;
  await page.getByRole('button',{name:'Refresh impact metrics'}).click();
  await expect.poll(()=>calls).toBeGreaterThan(beforeRefresh);
  await expect(page.getByRole('row',{name:/Status transitions/}).getByRole('cell').last()).toHaveText('+4');
  await expect(page.getByRole('columnheader',{name:'Change (recent − previous)'})).toBeVisible();
});

test('V41 HR policy empty state preserves management without a linked employee',async({page})=>{
  await policyFixture(page,'hr');
  await page.route('**/api/compliance/access',r=>r.fulfill({json:{role:'hr',can_manage:true,can_acknowledge:false}}));
  await page.route('**/api/compliance/summary',r=>r.fulfill({json:{total:0,draft:0,published:0,archived:0}}));
  await page.route('**/api/compliance/policies?*',r=>r.fulfill({json:[]}));
  await page.goto(base+'/app/compliance');
  await expect(page.getByText('Your HR policy management access is available.',{exact:false})).toBeVisible();
  await expect(page.getByRole('region',{name:'Policy revision totals'}).locator('.kpi-tile-value')).toHaveText(['0','0','0','0']);
  await expect(page.getByRole('button',{name:'Next policies'})).toHaveCount(0);
  await page.getByRole('button',{name:'Create first policy'}).click();
  await expect(page.getByRole('region',{name:'Create policy draft'})).toBeVisible();
});
test('V41 policy library filters only server-authorized revisions before pagination',async({page})=>{
  await policyFixture(page,'employee');
  const day=new Date().toISOString().slice(0,10);
  const requested=[];
  const rows=[
    {id:1,code:'HANDBOOK',revision:2,title:'Current handbook',category:'HR',body:'Synthetic',status:'Published',due_date:day},
    {id:2,code:'HANDBOOK',revision:1,title:'Prior handbook',category:'HR',body:'Synthetic',status:'Archived',due_date:day,acknowledged_at:'2026-01-01T00:00:00Z'},
    {id:3,code:'SAFETY',revision:1,title:'Current safety',category:'HR',body:'Synthetic',status:'Published',due_date:day}
  ];
  await page.route('**/api/compliance/summary',r=>r.fulfill({json:{total:3,draft:0,published:2,archived:1}}));
  await page.route('**/api/compliance/policies?*',route=>{
    const q=Object.fromEntries(new URL(route.request().url()).searchParams);requested.push(q);
    return route.fulfill({json:rows.filter(p=>(!q.status||p.status===q.status)&&(!q.code||p.code===q.code)).slice(Number(q.offset),Number(q.offset)+Number(q.limit))});
  });
  await page.goto(base+'/app/compliance');
  await expect(page.getByRole('button',{name:'Open Current handbook revision 2'})).toBeVisible();
  await expect(page.getByLabel('Policy status').locator('option[value="Draft"]')).toHaveCount(0);
  await page.getByLabel('Policy status').selectOption('Archived');
  await expect(page.getByRole('button',{name:'Open Prior handbook revision 1'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Open Current handbook revision 2'})).toHaveCount(0);
  await page.getByLabel('Find policy code').fill('safety');
  await page.getByRole('button',{name:'Find policies'}).click();
  await expect(page.getByText('No visible policies match these filters.')).toBeVisible();
  expect(requested.some(q=>q.status==='Archived'&&q.code==='SAFETY'&&q.offset==='0')).toBeTruthy();
  await page.getByRole('button',{name:'Clear policy filters'}).click();
  await expect(page.getByRole('button',{name:'Open Current safety revision 1'})).toBeVisible();
});


test('V42 profile settings show read-only role and persist explicit theme choice',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  let logoutCalls=0;
  await page.route('**/api/auth/logout',r=>{logoutCalls++;return r.fulfill({json:{message:'Logged out successfully'}});});
  await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.syntheticCopiedEmail=value;}}});});
  await page.route('**/api/attendance-leave/access',r=>r.fulfill({json:{role:'hr',own_employee_id:null}}));
  await page.goto(base+'/app/action-centre');
  await page.getByRole('button',{name:'Open workspace navigation'}).click();
  await page.getByRole('button',{name:'Profile & Settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Profile & Settings'});
  await expect(dialog.getByText('hr@example.com',{exact:true})).toBeVisible();
  await expect(dialog.getByText('HR workspace',{exact:true})).toBeVisible();
  await expect(dialog.getByText('Not linked to an active employee record',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Copy account email'}).click();
  await expect(dialog.getByText('Email copied.',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>window.syntheticCopiedEmail)).toBe('hr@example.com');
  await expect(dialog.getByRole('button',{name:'Sign out of this session'})).toBeVisible();
  await dialog.getByRole('button',{name:'Dark',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Dark',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await dialog.getByRole('button',{name:'Close settings'}).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.getByRole('button',{name:'Open workspace navigation'}).click();
  await page.getByRole('button',{name:'Profile & Settings',exact:true}).click();
  await dialog.getByRole('button',{name:'Light',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(dialog.getByRole('button',{name:'Light',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button',{name:'Open workspace navigation'}).click();
  await page.getByRole('button',{name:'Profile & Settings',exact:true}).click();
  await dialog.getByRole('button',{name:'Sign out of this session'}).click();
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(logoutCalls).toBe(1);
});


test('V43 helpdesk request detail and comments remain bound to latest selection',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const rows=[301,302,303].map(id=>({id,title:'Synthetic ticket '+id,description:'Synthetic body '+id,category:'General',priority:'High',status:'Submitted',version:1,assigned_to:null,events:[]}));
  let releaseOld,releaseClosed,oldStarted=false,oldSettled=false,closedStarted=false,closedSettled=false,failSecond=true;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;});
  const closedGate=new Promise(resolve=>{releaseClosed=resolve;});
  await page.route('**/api/hr-operations/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/summary'))return route.fulfill({json:{total:3,by_status:{Submitted:3},scope:'all'}});
    if(path.endsWith('/intelligence'))return route.fulfill({json:{counts:{active:3}}});
    if(path.endsWith('/assignees'))return route.fulfill({json:[]});
    if(path.endsWith('/requests'))return route.fulfill({json:rows});
    const match=path.match(/requests\/(\d+)(\/comments)?$/);
    if(!match)return route.fulfill({json:[]});
    const id=Number(match[1]),comments=Boolean(match[2]);
    if(id===301&&!comments){oldStarted=true;await oldGate;try{await route.fulfill({json:rows[0]});}catch{}oldSettled=true;return;}
    if(id===303&&!comments){closedStarted=true;await closedGate;try{await route.fulfill({json:rows[2]});}catch{}closedSettled=true;return;}
    if(id===302&&!comments&&failSecond)return route.fulfill({status:503,json:{detail:'Synthetic request unavailable'}});
    return route.fulfill({json:comments?[{id,body:'Synthetic comment '+id,visibility:'internal',mine:true}]:rows.find(row=>row.id===id)});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:/Synthetic ticket 301/}).click();
  await expect.poll(()=>oldStarted).toBe(true);
  await page.getByRole('button',{name:/Synthetic ticket 302/}).click();
  await expect(page.getByText('Synthetic request unavailable',{exact:true})).toBeVisible();
  failSecond=false;
  await page.getByRole('button',{name:'Retry request details'}).click();
  const details=page.getByRole('region',{name:'Request details'});
  await expect(details.getByRole('heading',{name:'Synthetic ticket 302'})).toBeVisible();
  await expect(details.getByText('Synthetic comment 302',{exact:true})).toBeVisible();
  releaseOld();await expect.poll(()=>oldSettled).toBe(true);
  await expect(details.getByRole('heading',{name:'Synthetic ticket 302'})).toBeVisible();
  await expect(details.getByText('Synthetic comment 301',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:/Synthetic ticket 303/}).click();
  await expect.poll(()=>closedStarted).toBe(true);
  await page.getByRole('button',{name:'Close details'}).click();
  releaseClosed();await expect.poll(()=>closedSettled).toBe(true);
  await expect(details).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Request loading and recovery'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V44 audit log pagination and applied filters are server scoped with retry',async({page})=>{
  await page.setViewportSize({width:375,height:900});await loginFixture(page,'admin');
  await page.route('**/api/users',r=>r.fulfill({json:[{id:1,email:'admin@example.com',role:'admin',is_active:true}]}));
  const rows=Array.from({length:205},(_,i)=>({id:i+1,actor_email:'synthetic@example.com',action:i<102?'LOGIN_FAILED':'USER_UPDATED',module:i<102?'Authentication':'Users & Roles',details:'Synthetic audit '+(i+1),result:i===0?'allowed':'denied',created_at:'2026-12-27T00:00:00Z'}));let fail=false;
  await page.route('**/api/audit-logs?*',r=>{
    if(fail)return r.fulfill({status:503,json:{detail:'Synthetic audit outage'}});
    const q=new URL(r.request().url()).searchParams,action=q.get('action'),module=q.get('module'),search=q.get('search'),skip=Number(q.get('skip')),limit=Number(q.get('limit'));
    return r.fulfill({json:rows.filter(x=>(!action||x.action===action)&&(!module||x.module===module)&&(!search||x.details.includes(search))).slice(skip,skip+limit)});
  });
  await page.goto(base+'/app/admin');
  const panel=page.getByRole('region',{name:'Audit logs'});
  await expect(panel.getByText('Events 1–100 · page 1',{exact:true})).toBeVisible();
  await expect(panel.getByText('Legacy result mismatch: sign-in failed',{exact:true})).toBeVisible();
  await panel.getByLabel('Exact audit action').fill('LOGIN_FAILED');
  await panel.getByLabel('Exact audit module').fill('Authentication');
  await panel.getByRole('button',{name:'Filter',exact:true}).click();
  await expect(panel.getByText('Applied filters: action: LOGIN_FAILED · module: Authentication')).toBeVisible();
  await panel.getByLabel('Exact audit action').fill('USER_UPDATED');
  await panel.getByRole('button',{name:'Next audit page'}).click();
  await expect(panel.getByText('Events 101–102 · page 2',{exact:true})).toBeVisible();
  await expect(panel.getByText('Synthetic audit 102',{exact:true})).toBeVisible();
  await expect(panel.getByText('Synthetic audit 103',{exact:true})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Next audit page'})).toBeDisabled();
  fail=true;await panel.getByRole('button',{name:'Refresh audit logs'}).click();
  await expect(panel.getByText('Audit logs: Synthetic audit outage',{exact:true})).toBeVisible();
  await expect(panel.getByText('Synthetic audit 102',{exact:true})).toBeVisible();
  fail=false;await panel.getByRole('button',{name:'Refresh audit logs'}).click();
  await expect(panel.getByText('Audit logs: Synthetic audit outage',{exact:true})).toHaveCount(0);
  await panel.getByRole('button',{name:'Clear audit filters'}).click();
  await expect(panel.getByText('Events 1–100 · page 1',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V46 HR can resolve an ambiguous manager reference using a unique employee ID',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const rows=employeeFixture.slice(0,4).map((row,index)=>({...row,full_name:['Synthetic report','Duplicate manager','Duplicate manager','Duplicate manager'][index],is_active:index!==3,manager:index===0?'Duplicate manager':''}));
  let saved=null;
  await page.route('**/api/employees/search',route=>route.fulfill({json:rows}));
  await page.route('**/api/employees/1',route=>{
    if(route.request().method()==='PUT'){saved=route.request().postDataJSON();rows[0]={...rows[0],...saved};return route.fulfill({json:rows[0]});}
    return route.fulfill({json:rows[0]});
  });
  await page.goto(base+'/app/employees');
  await page.getByRole('button',{name:'View profile for Synthetic report (SYN-001)'}).click();
  await page.getByRole('button',{name:'Edit employee',exact:true}).click();
  const manager=page.getByLabel('Manager',{exact:true});
  await expect(manager).toHaveValue('Duplicate manager');
  await expect(page.getByText('Multiple directory matches. Choose a unique employee ID to resolve the reporting reference.')).toBeVisible();
  const choices=page.getByLabel('Choose a directory reference');
  await expect(choices.locator('option')).toHaveCount(3);
  await choices.selectOption('SYN-002');
  await expect(manager).toHaveValue('SYN-002');
  await expect(page.getByText('Multiple directory matches. Choose a unique employee ID to resolve the reporting reference.')).toHaveCount(0);
  await page.getByRole('button',{name:'Save Employee',exact:true}).click();
  await expect.poll(()=>saved?.manager).toBe('SYN-002');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V47 onboarding task filters combine search status and milestone within the selected plan',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const rows=[onboardingFixture[0],{...onboardingFixture[0],id:2,employee_id:2,employee_name:'Synthetic second joiner',tasks:[{id:103,phase:'day_30',title:'Other plan task',category:'General',due_day:7,is_completed:false}]}];
  await page.route('**/api/onboarding',route=>route.fulfill({json:rows}));
  await page.route('**/api/employees/search',route=>route.fulfill({json:[]}));
  await page.goto(base+'/app/onboarding');
  await expect(page.getByText('2 of 2 tasks shown',{exact:true})).toBeVisible();
  const search=page.getByLabel('Search onboarding tasks');
  const status=page.getByLabel('Filter onboarding tasks');
  const phase=page.getByLabel('Filter onboarding milestone');
  await search.fill('orientation');
  await expect(page.getByText('1 of 2 tasks shown',{exact:true})).toBeVisible();
  await expect(page.getByText('Complete orientation',{exact:true})).toBeVisible();
  await status.selectOption('pending');
  await expect(page.getByText('0 of 2 tasks shown',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Clear task filters'}).click();
  await expect(page.getByText('2 of 2 tasks shown',{exact:true})).toBeVisible();
  await phase.selectOption('day_60');
  await expect(page.getByText('1 of 2 tasks shown',{exact:true})).toBeVisible();
  await expect(page.getByText('Review milestones',{exact:true})).toBeVisible();
  await expect(page.getByText('Complete orientation',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'View onboarding for Synthetic second joiner'}).click();
  await expect(search).toHaveValue('');
  await expect(status).toHaveValue('all');
  await expect(phase).toHaveValue('all');
  await expect(page.getByText('1 of 1 tasks shown',{exact:true})).toBeVisible();
  await expect(page.getByText('Other plan task',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V48 goal deadline review includes overdue upcoming undated and completed records',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await goalsFixture(page,'hr');
  const day=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
  const rows=[
    {...v71Goal,id:801,title:'Synthetic late goal',status:'In Progress',progress:20,due_date:day(-2)},
    {...v71Goal,id:802,title:'Synthetic upcoming goal',status:'In Progress',progress:40,due_date:day(3)},
    {...v71Goal,id:803,title:'Synthetic later goal',status:'Not Started',progress:0,due_date:day(20)},
    {...v71Goal,id:804,title:'Synthetic undated goal',status:'Not Started',progress:0,due_date:null},
    {...v71Goal,id:805,title:'Synthetic completed goal',status:'Completed',progress:100,due_date:day(-10)}
  ];
  await page.route('**/api/goals',route=>route.fulfill({json:rows}));
  await page.goto(base+'/app/goals');
  await page.getByRole('button',{name:'Timeline',exact:true}).click();
  const panel=page.getByRole('region',{name:'Goal deadlines'});
  await expect(panel.getByText('5 of 5 goals shown',{exact:true})).toBeVisible();
  await expect(panel.getByText('2 days overdue',{exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'Due within 7 days (1)',exact:true}).click();
  await expect(panel.getByText('1 of 5 goals shown',{exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Synthetic upcoming goal',exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Synthetic late goal',exact:true})).toHaveCount(0);
  await panel.getByRole('button',{name:'No valid due date (1)',exact:true}).click();
  await expect(panel.getByRole('button',{name:'Synthetic undated goal',exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'Completed (1)',exact:true}).click();
  await expect(panel.getByRole('button',{name:'Synthetic completed goal',exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'Synthetic completed goal',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Goal details'})).toBeVisible();
  await page.getByRole('button',{name:'Close goal details'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('V48 failed goal filter never presents previous-filter records as current',async({page})=>{
  await goalsFixture(page,'hr');
  let available=false;
  await page.route('**/api/goals?*',route=>{
    const query=new URL(route.request().url()).searchParams;
    if(query.get('search')==='unavailable'){
      return available?route.fulfill({json:[{...v71Goal,id:901,title:'Synthetic recovered goal'}]}):route.fulfill({status:503,json:{detail:'Synthetic goal filter unavailable'}});
    }
    return route.fallback();
  });
  await page.goto(base+'/app/goals');
  await expect(page.getByRole('button',{name:'Synthetic performance goal',exact:true})).toBeVisible();
  await page.getByLabel('Search goals').fill('unavailable');
  await expect(page.getByText('Unable to load matching goals',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Synthetic performance goal',exact:true})).toHaveCount(0);
  available=true;
  await page.getByRole('button',{name:'Retry goals',exact:true}).click();
  await expect(page.getByRole('button',{name:'Synthetic recovered goal',exact:true})).toBeVisible();
  await expect(page.getByText('Unable to load matching goals',{exact:true})).toHaveCount(0);
});

test('V49 attendance history status is scoped to history, not the active personal clock',async({page})=>{
  await attendanceFixture(page,'employee');
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'Check in',exact:true}).click();
  await expect(page.getByText('Checked in successfully.')).toBeVisible();
  await page.getByLabel('Attendance history status').selectOption('Completed');
  await expect(page.getByText('No matching attendance records in the selected range.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Check out',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Check out',exact:true}).click();
  await expect(page.getByRole('region',{name:'Attendance history'}).locator('.status-pill')).toHaveText('Completed');
  await page.getByLabel('Attendance history status').selectOption('Checked In');
  await expect(page.getByText('No matching attendance records in the selected range.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Check in',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Next attendance'})).toBeDisabled();
});
test('V49 attendance history exact continuation and filter reset',async({page})=>{
  await attendanceFixture(page,'hr');
  const day=new Date().toISOString().slice(0,10);
  const rows=Array.from({length:51},(_,i)=>({id:i+1,employee_id:21,work_date:day,check_in_at:day+'T09:00:00Z',check_out_at:day+'T10:00:00Z',status:'Completed',worked_minutes:60}));
  await page.route('**/api/attendance-leave/attendance?**',route=>{
    const p=new URL(route.request().url()).searchParams;
    if(p.has('employee_id'))return route.fulfill({json:[]});
    const offset=Number(p.get('offset')||0),limit=Number(p.get('limit')||50),status=p.get('status');
    return route.fulfill({json:rows.filter(row=>!status||row.status===status).slice(offset,offset+limit)});
  });
  await page.goto(base+'/app/attendance-leave');
  const history=page.getByRole('region',{name:'Attendance history'});
  await expect(history.locator('.status-pill')).toHaveCount(50);
  await history.getByRole('button',{name:'Next attendance'}).click();
  await expect(history.locator('.status-pill')).toHaveCount(1);
  await expect(history.getByRole('button',{name:'Next attendance'})).toBeDisabled();
  await history.getByLabel('Attendance history status').selectOption('Completed');
  await expect(history.locator('.status-pill')).toHaveCount(50);
  await expect(history.getByRole('button',{name:'Previous attendance'})).toBeDisabled();
});

test('V50 payroll period filters preserve authorized totals and scope',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/access'))return route.fulfill({json:{capabilities:['period.read'],own_employee_id:null}});
    if(path.endsWith('/payroll/periods'))return route.fulfill({json:[{id:1,year:2026,month:12,currency:'INR',status:'Open',version:1},{id:2,year:2026,month:11,currency:'INR',status:'Locked',version:1},{id:3,year:2025,month:12,currency:'INR',status:'Locked',version:1}]});
    if(path.endsWith('/payroll/release-availability'))return route.fulfill({json:{disbursements:false}});
    return route.fulfill({json:[]});
  });
  await page.setViewportSize({width:375,height:900});
  await page.goto(base+'/app/payroll');
  await expect(page.getByText('Showing 3 of 3 listed periods.')).toBeVisible();
  await page.getByLabel('Period year',{exact:true}).selectOption('2026');
  await page.getByLabel('Period status',{exact:true}).selectOption('Locked');
  await expect(page.getByText('Showing 1 of 3 listed periods.')).toBeVisible();
  await expect(page.getByText('2026 / 11',{exact:true})).toBeVisible();
  await expect(page.getByText('2026 / 12',{exact:true})).toHaveCount(0);
  await expect(page.getByText('2025 / 12',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Clear period filters'}).click();
  await expect(page.getByText('Showing 3 of 3 listed periods.')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
test('V50 payroll refresh fails closed after release or access becomes unavailable',async({page})=>{
  await loginFixture(page,'hr');
  let phase=0;const accessRequests=[];
  await page.route('**/api/payroll/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/payroll/access'))return phase===3?route.fulfill({status:403,json:{detail:'Synthetic payroll access denied'}}):route.fulfill({json:{capabilities:[],own_employee_id:null}});
    if(path.endsWith('/payroll/release-availability'))return phase===1?route.fulfill({status:503,json:{detail:'Synthetic availability outage'}}):route.fulfill({json:{disbursements:true}});
    if(path.endsWith('/disbursements/access')){accessRequests.push(phase);return route.fulfill({json:{capabilities:[]}});}
    if(path.includes('/disbursements/'))throw Error('Unexpected payment request');
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await expect.poll(()=>accessRequests.includes(0)).toBe(true);
  await expect(page.getByText(/External payment evidence is available only/)).toBeVisible();
  phase=1;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByText(/Payment feature availability could not be confirmed/)).toBeVisible();
  await expect(page.getByText('Availability unknown',{exact:true})).toHaveCount(2);
  expect(accessRequests).not.toContain(1);
  phase=2;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect.poll(()=>accessRequests.includes(2)).toBe(true);
  phase=3;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByText('Synthetic payroll access denied',{exact:true})).toBeVisible();
  await expect(page.getByText(/Payment feature availability could not be confirmed/)).toBeVisible();
  await expect(page.getByRole('region',{name:'Disbursement Centre'})).toHaveCount(0);
  expect(accessRequests).not.toContain(1);
  expect(accessRequests).not.toContain(3);
});

test('V52 revoked document detail is removed after refresh and no download remains',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  const doc={id:92,title:'Experience Certificate',employee_id:1,status:'Issued',version:2,template_id:1};
  let revoked=false;
  await page.route('**/api/hr-documents**',route=>{
    const p=new URL(route.request().url());
    if(p.pathname.endsWith('/92'))return revoked?route.fulfill({status:404,json:{detail:'Document no longer available'}}):route.fulfill({json:{...doc,versions:[{version:2,sha256:'a'.repeat(64)}],events:[]}});
    expect(p.searchParams.get('limit')).toBe('51');
    return route.fulfill({json:revoked?[]:[doc]});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Document Centre',exact:true}).click();
  const panel=page.getByRole('region',{name:'Document Centre'});
  await panel.getByRole('button',{name:/Experience Certificate/}).click();
  await expect(panel.getByRole('button',{name:'Download PDF',exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Next documents'})).toBeDisabled();
  revoked=true;
  await panel.getByRole('button',{name:'Refresh documents'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Document no longer available');
  await expect(panel.getByRole('button',{name:'Download PDF',exact:true})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Document details'})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:/Experience Certificate/})).toHaveCount(0);
});
test('V52 work decision success with failed list refresh removes stale action and confirms outcome',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  let failed=false,posts=0;
  const row={id:97,title:'Synthetic assigned task',description:'Synthetic work',kind:'Task',priority:'High',status:'Pending',owner_id:1,version:1,step_count:0,due_at:'2026-12-31T00:00:00Z',timing:'on_track',blocked:false,actions:['Start'],events:[]};
  await page.route('**/api/hr-work/**',route=>{
    const p=new URL(route.request().url());
    if(p.pathname.endsWith('/summary'))return route.fulfill({json:{active:1,my_inbox:1}});
    if(p.pathname.endsWith('/decision')){posts++;failed=true;return route.fulfill({json:{...row,status:'In Progress',version:2}});}
    if(p.pathname.endsWith('/97'))return route.fulfill({json:row});
    expect(p.searchParams.get('limit')).toBe('51');
    return failed?route.fulfill({status:503,json:{detail:'Queue temporarily unavailable'}}):route.fulfill({json:[row]});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Approvals & Tasks',exact:true}).click();
  const panel=page.getByRole('region',{name:'Approvals and Tasks'});
  await panel.getByRole('button',{name:/Synthetic assigned task/}).click();
  const detail=page.getByRole('region',{name:'Work item details'});
  await detail.getByLabel('Decision reason').fill('Synthetic decision');
  await detail.getByRole('button',{name:'Confirm decision'}).click();
  await expect(panel.getByText('Work decision recorded.',{exact:true})).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveText('Queue temporarily unavailable');
  await expect(detail).toHaveCount(0);
  await expect(panel.getByRole('button',{name:/Synthetic assigned task/})).toHaveCount(0);
  expect(posts).toBe(1);
});
test('V52 offboarding case refresh revokes stale actionable detail',async({page})=>{
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  const row={id:98,employee_id:1,status:'Open',version:1,notice_date:'2026-12-01',last_day:'2026-12-31',notice_days:30,days_remaining:16,clearances:[]};
  let denied=false;
  await page.route('**/api/hr-offboarding/**',route=>{
    const p=new URL(route.request().url());
    if(p.pathname.endsWith('/98'))return denied?route.fulfill({status:403,json:{detail:'Exit case access unavailable'}}):route.fulfill({json:row});
    expect(p.searchParams.get('limit')).toBe('51');
    return route.fulfill({json:denied?[]:[row]});
  });
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Offboarding',exact:true}).click();
  const panel=page.getByRole('region',{name:'Offboarding workspace'});
  await panel.getByRole('button',{name:/Exit case #98/}).click();
  await expect(panel.getByRole('button',{name:'Record feedback'})).toBeVisible();
  denied=true;
  await panel.getByRole('button',{name:'Refresh cases'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Exit case access unavailable');
  await expect(page.getByRole('region',{name:'Exit case details'})).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Record feedback'})).toHaveCount(0);
});

test('V53 pulse rejects unverified aggregate data and retries without revealing small counts',async({page})=>{
  const questions=await pulseFixture(page,'hr');
  const day=new Date().toISOString().slice(0,10);
  await page.route('**/api/pulse/surveys?**',route=>route.fulfill({json:[{id:8,title:'Closed synthetic pulse',deadline:day,status:'Closed',eligible:true,submitted:true,can_submit:false}]}));
  let valid=false;
  await page.route('**/api/pulse/surveys/8/results',route=>route.fulfill({json:{status:'available',minimum_responses:5,eligible_count:10,response_count:valid?5:4,response_rate:valid?50:40,questions:questions.map(q=>({...q,average:valid?4.2:5.5}))}}));
  await page.goto(base+'/app/pulse');
  await page.getByRole('button',{name:'Open Closed synthetic pulse'}).click();
  const panel=page.getByRole('region',{name:'Aggregate results'});
  await expect(panel.getByRole('alert')).toContainText('Survey report could not be verified.');
  await expect(panel.getByText('Responses',{exact:true})).toHaveCount(0);
  await expect(panel.locator('progress')).toHaveCount(0);
  valid=true;
  await panel.getByRole('button',{name:'Retry survey results'}).click();
  await expect(panel.getByText('50%',{exact:true})).toBeVisible();
  await expect(panel.getByText('4.20 / 5',{exact:true})).toHaveCount(5);
});


test('V54 recruitment refresh keeps current filter after delayed mutation and hides failed results',async({page})=>{
  await loginFixture(page,'hr');
  const first={id:701,candidate_id:'SYN-FIRST',full_name:'First synthetic candidate',email:'first@example.com',role:'Analyst',department:'Ops',source:'Direct',stage:'Applied',applied_date:'2026-12-01',updated_at:'2026-12-02T00:00:00'};
  const second={...first,id:702,candidate_id:'SYN-SECOND',full_name:'Second synthetic candidate',email:'second@example.com'};
  let mutationStarted=false, releaseMutation, fail=false;
  const held=new Promise(resolve=>{releaseMutation=resolve});
  await page.route('**/api/candidates**',async route=>{
    const u=new URL(route.request().url());
    if(route.request().method()==='PATCH'){
      expect(u.searchParams.get('expected_updated_at')).toBe(first.updated_at);
      mutationStarted=true;
      await held;
      return route.fulfill({json:{...first,stage:'Screening'}});
    }
    if(fail)return route.fulfill({status:503,json:{detail:'Recruitment temporarily unavailable'}});
    return route.fulfill({json:u.searchParams.get('search')==='Second'?[second]:[first]});
  });
  await page.route('**/api/recruitment/summary',route=>route.fulfill({json:{total_candidates:2,open_pipeline:2,hired_candidates:0,hire_conversion_rate:0}}));
  await page.goto(base+'/app/recruitment');
  await page.getByRole('button',{name:first.full_name}).waitFor();
  await page.getByRole('button',{name:'Pipeline',exact:true}).click();
  await page.getByLabel('Stage for '+first.full_name).selectOption('Screening');
  await expect.poll(()=>mutationStarted).toBeTruthy();
  await page.getByPlaceholder('Search candidates, role, source...').fill('Second');
  await expect(page.getByRole('button',{name:second.full_name})).toBeVisible();
  releaseMutation();
  await expect(page.getByText('Moved '+first.full_name+' to Screening.')).toBeVisible();
  await expect(page.getByRole('button',{name:second.full_name})).toBeVisible();
  await expect(page.getByRole('button',{name:first.full_name})).toHaveCount(0);
  fail=true;
  await page.getByRole('button',{name:'Filter',exact:true}).click();
  await expect(page.getByRole('button',{name:'Retry recruitment'})).toBeVisible();
  await expect(page.getByRole('button',{name:second.full_name})).toHaveCount(0);
  await expect(page.getByText('No candidates recorded')).toHaveCount(0);
  fail=false;
  await page.getByRole('button',{name:'Retry recruitment'}).click();
  await expect(page.getByRole('button',{name:second.full_name})).toBeVisible();
  await expect(page.getByRole('button',{name:'Next',exact:true})).toBeDisabled();
});


test('V55 compliance distinguishes late receipts and uses exact lookahead pagination',async({page})=>{
  await policyFixture(page,'hr');
  const rows=Array.from({length:51},(_,i)=>({employee_id:'SYN-TIME-'+i,name:'Synthetic receipt '+i,acknowledged_at:'2026-12-28T00:00:00Z',receipt_timing:i===50?'late':'on_time'}));
  await page.route('**/api/compliance/policies/*/coverage?*',route=>{
    const q=new URL(route.request().url()).searchParams;
    let records=q.get('receipt_status')==='late'?rows.filter(r=>r.receipt_timing==='late'):rows;
    const offset=Number(q.get('offset')||0),limit=Number(q.get('limit')||50);
    return route.fulfill({json:{scope:'current_active_linked',eligible:51,acknowledged:51,on_time:50,late:1,pending:0,overdue:0,records:records.slice(offset,offset+limit)}});
  });
  await page.goto(base+'/app/compliance');
  await page.getByRole('button',{name:'Open Workplace conduct revision 1'}).click();
  const tracking=page.getByRole('region',{name:'Acknowledgement tracking'});
  await expect(tracking.getByText('Synthetic receipt 0',{exact:true})).toBeVisible();
  await expect(tracking.getByText('Synthetic receipt 50',{exact:true})).toHaveCount(0);
  await tracking.getByRole('button',{name:'Next employees'}).click();
  await expect(tracking.getByText('Synthetic receipt 50',{exact:true})).toBeVisible();
  await expect(tracking.getByText(/UTC · Late/)).toBeVisible();
  await expect(tracking.getByRole('button',{name:'Next employees'})).toBeDisabled();
  await tracking.getByLabel('Receipt status').selectOption('late');
  await expect(tracking.getByText('Synthetic receipt 50',{exact:true})).toBeVisible();
  await expect(tracking.getByRole('button',{name:'Previous employees'})).toBeDisabled();
  await expect(tracking.getByText('Synthetic receipt 0',{exact:true})).toHaveCount(0);
});


test('V56 workforce analytics excludes unverified tenure and blocks stale exports without losing selection',async({page})=>{
  await loginFixture(page,'hr');
  let mode='ready';
  await page.route('**/api/analytics/summary',route=>mode==='forbidden'
    ?route.fulfill({status:403,json:{detail:'Analytics access revoked'}})
    :mode==='error'?route.fulfill({status:503,json:{detail:'Synthetic refresh unavailable'}})
    :route.fulfill({json:{...v16Analytics,total_employees:5,active_employees:2,planning_active_headcount:1,planning_active_exclusions:1,tenure_sample_count:2,tenure_excluded_count:3,future_joiners:1,tenure_basis:'Verified elapsed tenure only.',lifecycle:{recorded_exits:1,future_exit_records:1,status_breakdown:{Active:3}}}}));
  await page.goto(base+'/app/analytics');
  await expect(page.getByText('2 verified records · 3 excluded')).toBeVisible();
  await expect(page.getByText(/1 future start\(s\) excluded from actual joining activity/)).toBeVisible();
  await expect(page.getByRole('region',{name:'Workforce scenario planning'}).getByText('Current active headcount:',{exact:false})).toContainText('1');
  const report=page.getByRole('region',{name:'Workforce report builder'});
  await report.getByRole('button',{name:'Clear selection'}).click();
  await report.getByRole('checkbox',{name:'Department breakdown'}).check();
  mode='error';
  await page.getByRole('button',{name:'Refresh analytics',exact:true}).click();
  await expect(report.getByRole('button',{name:'Download CSV'})).toBeDisabled();
  await expect(report.getByRole('checkbox',{name:'Department breakdown'})).toBeChecked();
  mode='ready';
  await page.getByRole('button',{name:'Refresh analytics',exact:true}).click();
  await expect(report.getByRole('button',{name:'Download CSV'})).toBeEnabled();
  mode='forbidden';
  await page.getByRole('button',{name:'Refresh analytics',exact:true}).click();
  await expect(page.getByRole('button',{name:'Retry analytics'})).toBeVisible();
  await expect(report).toHaveCount(0);
  await expect(page.getByText('Total Employees',{exact:true})).toHaveCount(0);
});

test('V58 admin can restore archived accounts and fails closed on account refresh error',async({page})=>{
  await loginFixture(page,'admin');
  const admin={id:1,email:'admin@example.com',role:'admin',is_active:true};
  const archived={id:88,email:'synthetic-archived@example.com',role:'employee',is_active:false,updated_at:'2026-12-28T00:00:00'};
  let restored=false,fail=false;
  await page.route('**/api/users',route=>fail?route.fulfill({status:503,json:{detail:'Synthetic account outage'}}):route.fulfill({json:restored?[admin,{...archived,is_active:true}]:[admin]}));
  await page.route('**/api/users?archived=true',route=>route.fulfill({json:restored?[]:[archived]}));
  await page.route('**/api/users/88/restore?*',route=>{
    expect(new URL(route.request().url()).searchParams.get('expected_updated_at')).toBe(archived.updated_at);
    restored=true;return route.fulfill({json:{...archived,is_active:true}});
  });
  await page.route('**/api/audit-logs?*',route=>route.fulfill({json:[]}));
  await page.goto(base+'/app/admin');
  await page.getByRole('button',{name:'Archived accounts',exact:true}).click();
  await expect(page.getByText(archived.email,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Edit role'})).toHaveCount(0);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Restore account'}).click();
  await expect(page.getByText('Restored user '+archived.email+'.')).toBeVisible();
  await expect(page.getByText(archived.email,{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Show current accounts'}).click();
  await expect(page.getByText(archived.email,{exact:true})).toBeVisible();
  fail=true;
  await page.getByRole('button',{name:'Refresh accounts'}).click();
  await expect(page.getByText('Account list unavailable.',{exact:false})).toBeVisible();
  await expect(page.getByText(archived.email,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Create User',exact:true})).toBeDisabled();
});

test('V59 HR retires and reactivates leave types without hiding existing requests',async({page})=>{
  await attendanceFixture(page,'hr');
  let active=true;
  const day=new Date().toISOString().slice(0,10);
  await page.route('**/api/attendance-leave/leave-types',route=>route.fulfill({json:[{id:1,code:'ANNUAL',label:'Annual leave',active}]}));
  await page.route('**/api/attendance-leave/leave-types/1',route=>{
    const body=route.request().postDataJSON();
    expect(body.expected_active).toBe(active);
    active=body.active;
    return route.fulfill({json:{id:1,code:'ANNUAL',label:'Annual leave',active}});
  });
  await page.route('**/api/attendance-leave/requests?*',route=>route.fulfill({json:[{id:1,employee_id:20,leave_type_id:1,start_date:day,end_date:day,days:1,status:'Approved',version:2}]}));
  await page.goto(base+'/app/attendance-leave');
  await page.getByRole('button',{name:'HR setup',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Retire ANNUAL'}).click();
  await expect(page.getByRole('button',{name:'Reactivate ANNUAL'})).toBeVisible();
  await page.getByRole('button',{name:'Leave requests',exact:true}).click();
  await expect(page.getByLabel('Leave type',{exact:true})).toBeDisabled();
  await expect(page.getByText('You · Annual leave',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'HR setup',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Reactivate ANNUAL'}).click();
  await expect(page.getByRole('button',{name:'Retire ANNUAL'})).toBeVisible();
});

test('V60 action centre removes stale review after failed refresh and recovers',async({page})=>{
  await loginFixture(page,'hr');
  let failed=false;
  const row={id:'performance_goal:1',title:'Synthetic stale review',department:'Test',deadline:'unscheduled',action:{status:'open',updated_at:null}};
  await page.route('**/api/people-friction/action-centre',route=>failed
    ?route.fulfill({status:503,json:{detail:'Action briefing unavailable'}})
    :route.fulfill({json:{as_of:'2026-12-28',summary:{active:1,unassigned:1,overdue:0,due_soon:0,escalations:0},briefing:['Synthetic briefing'],actions:[row]}}));
  await page.goto(base+'/app/action-centre');
  await page.getByRole('button',{name:'Review action'}).click();
  await expect(page.getByRole('region',{name:'Review intervention'})).toBeVisible();
  failed=true;
  await page.getByRole('button',{name:'Refresh briefing'}).click();
  await expect(page.getByRole('alert')).toContainText('Action briefing unavailable');
  await expect(page.getByRole('region',{name:'Review intervention'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Review action'})).toHaveCount(0);
  failed=false;
  await page.getByRole('button',{name:'Refresh briefing'}).click();
  await expect(page.getByRole('button',{name:'Review action'})).toBeVisible();
});

test('PE1 employee check-ins preserve the official result and show recorded evidence',async({page})=>{
  await goalsFixture(page,'employee');
  let checkIn=null;
  const row={id:33,goal_id:1,goal_title:'Synthetic quarterly goal',employee_name:'Synthetic employee',objective_title:'Synthetic objective',cycle:'2027-Q1',metric:'Cases resolved',target:10,official_actual:2,can_check_in:true,health:{status:'Needs check-in',reasons:['No check-in recorded']}};
  await page.route('**/api/performance-engine/key-results?*',route=>route.fulfill({json:{items:[{...row,latest_check_in:checkIn,health:checkIn?{status:'At risk',reasons:['Reported progress differs from the official result; review before updating']}:row.health}],attention:{scope:'visible_page',items:[checkIn?{category:'reported_gap',label:'Reported and official progress differ',count:1}:{category:'missing_check_in',label:'Missing or stale check-in',count:1}]},has_more:false}}));
  await page.route('**/api/performance-engine/key-results/33/check-ins?*',route=>route.fulfill({json:{items:checkIn?[checkIn]:[],has_more:false}}));
  await page.route('**/api/performance-engine/key-results/33/check-ins',route=>{
    const body=route.request().postDataJSON();
    expect(body.reported_actual).toBe(5);
    expect(body.note).toBe('Synthetic evidence');
    expect(body.request_key).toBeTruthy();
    checkIn={id:1,...body,submitter_role:'employee',official_actual_at_submission:2,target_at_submission:10,created_at:'2027-01-01T00:00:00'};
    return route.fulfill({status:201,json:checkIn});
  });
  await page.goto(base+'/app/goals');
  await page.getByRole('button',{name:'Check-ins',exact:true}).click();
  const panel=page.getByRole('region',{name:'Continuous OKR check-ins'});
  await expect(panel.getByText('Cases resolved: official 2 / 10')).toBeVisible();
  await expect(panel.getByText('Missing or stale check-in: 1')).toBeVisible();
  await panel.getByRole('button',{name:'Review check-ins for Cases resolved'}).click();
  await panel.getByLabel('Reported actual').fill('5');
  await panel.getByLabel('Confidence').selectOption('At risk');
  await panel.getByLabel('Evidence / progress note').fill('Synthetic evidence');
  await panel.getByRole('button',{name:'Record check-in'}).click();
  await expect(panel.getByText('Check-in recorded. Official result unchanged.')).toBeVisible();
  await expect(panel.getByText('Cases resolved: official 2 / 10 · Reported 5')).toBeVisible();
  await expect(panel.getByText('Reported and official progress differ: 1')).toBeVisible();
  await panel.getByRole('button',{name:'Review check-ins for Cases resolved'}).click();
  await expect(panel.getByText('Synthetic evidence',{exact:true})).toBeVisible();
});

test('PI1 payroll intelligence uses explicit audit grants and selected run evidence',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/payroll/**',route=>{
    const p=new URL(route.request().url()).pathname;
    const q=new URL(route.request().url()).searchParams;
    if(p.endsWith('/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(p.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','audit.read'],own_employee_id:null}});
    if(p.endsWith('/intelligence/runs'))return route.fulfill({json:{items:[{id:12,year:2026,month:12,revision:1,status:'Calculated',currency:'INR'},{id:11,year:2026,month:11,revision:1,status:'Calculated',currency:'INR'}],has_more:false}});
    if(p.endsWith('/intelligence/runs/12/audit')){
      expect(q.get('compare_run_id')).toBe('11');
      return route.fulfill({json:{audit:{run_ref:'12',currency:'INR',period_start:'2026-12-01',period_end:'2026-12-31',reconciliation_basis:'native exact line and net reconciliation',totals:{net:'11500.00'},amount_coverage:{net:1},counts:{calculated:1},candidate_count:1,finding_count:1,attention:{scope:'selected_run',items:[{category:'reconciliation',label:'Reconciliation findings',count:1}]},findings:[{employee_ref:'1',code:'NET_RECONCILIATION',severity:'critical',detail:'Synthetic finding'}],limitations:[],findings_has_more:false},variance:{comparison:'earlier_period',review_count:1,new_employee_refs_count:0,missing_employee_refs_count:0,total_changes:{net:'2500.00'},changes:[{employee_ref:'1',status:'review',reason:'Observed difference',net_change:'2500.00',evidence:[]}],limitations:[],changes_has_more:false}}});
    }
    if(p.endsWith('/intelligence/query')){
      const body=route.request().postDataJSON();
      if(body.question==='Show net pay for Alice')return route.fulfill({json:{answer:'Unsupported question.',source:null,intent:'unsupported',ai_enabled:false}});
      expect(body).toMatchObject({run_id:12,compare_run_id:11,question:'What is total net pay?'});
      return route.fulfill({json:{answer:'Net: INR 11500.00 (1 calculated rows).',source:{run_ref:'12',source_revision:'1',period_start:'2026-12-01',period_end:'2026-12-31'},ai_enabled:false}});
    }
    if(p.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[]}});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');
  await page.getByRole('button',{name:'Open payroll intelligence'}).click();
  const panel=page.getByRole('region',{name:'Payroll Intelligence',exact:true});
  await panel.getByLabel('Audit run').selectOption('12');
  await panel.getByLabel('Compare with').selectOption('11');
  await panel.getByRole('button',{name:'Audit selected run'}).click();
  await expect(panel.getByText('Recorded net change: INR 2500.00')).toBeVisible();
  await expect(panel.getByText('Reconciliation findings: 1')).toBeVisible();
  await panel.getByLabel('Ask about this payroll run').fill('What is total net pay?');
  await panel.getByRole('button',{name:'Ask payroll'}).click();
  await expect(panel.getByText('Net: INR 11500.00 (1 calculated rows).')).toBeVisible();
  await expect(panel.getByText('Source: run 12 · revision 1', {exact:false})).toBeVisible();
  await panel.getByLabel('Ask about this payroll run').fill('Show net pay for Alice');
  await panel.getByRole('button',{name:'Ask payroll'}).click();
  await expect(panel.getByText('No payroll evidence queried.')).toBeVisible();
  await expect(panel.getByText('Net: INR 11500.00 (1 calculated rows).')).toHaveCount(0);
});

test('PE2 assigned reviewer submits private feedback and sees only their released summary',async({page})=>{
  await goalsFixture(page,'employee');
  let submitted=false;
  const assignment={id:31,subject_name:'Synthetic colleague',relationship:'Peer',cycle_title:'Quarterly cycle',deadline:'2027-01-15',can_submit:true,submitted_at:null};
  await page.route('**/api/review-engine/mine?*',route=>route.fulfill({json:{assignments:[submitted?{...assignment,can_submit:false,submitted_at:'2027-01-01',strengths:'Synthetic strengths',growth:'Synthetic growth',evidence:'Synthetic example'}:assignment],released:[{id:2,cycle_title:'Previous cycle',summary:'My approved summary',released_at:'2026-12-01'}],assignments_has_more:false,released_has_more:false}}));
  await page.route('**/api/review-engine/assignments/31/submit',route=>{
    expect(route.request().postDataJSON()).toEqual({strengths:'Synthetic strengths',growth:'Synthetic growth',evidence:'Synthetic example'});
    submitted=true;return route.fulfill({json:{id:31,submitted_at:'2027-01-01'}});
  });
  await page.goto(base+'/app/goals');await page.getByRole('button',{name:'360 Reviews',exact:true}).click();
  const my=page.getByRole('region',{name:'My reviews'});
  await expect(page.getByRole('region',{name:'HR review administration'})).toHaveCount(0);
  await expect(my.getByText('My approved summary')).toBeVisible();
  await my.getByRole('button',{name:'Write feedback'}).click();
  await my.getByLabel('Strengths',{exact:true}).fill('Synthetic strengths');
  await my.getByLabel('Growth opportunities').fill('Synthetic growth');
  await my.getByLabel('Specific evidence and examples').fill('Synthetic example');
  await my.getByRole('button',{name:'Submit final feedback'}).click();
  await expect(my.getByText('Feedback submitted. Submitted responses cannot be changed.')).toBeVisible();
  await my.getByRole('button',{name:'View my response'}).click();
  await expect(my.getByLabel('Strengths',{exact:true})).toBeDisabled();
});

test('PE2 HR must review and explicitly confirm before releasing an evidence draft',async({page})=>{
  await goalsFixture(page,'hr');
  const cycle={id:7,title:'Synthetic closed cycle',period_start:'2026-10-01',period_end:'2026-12-31',deadline:'2027-01-10',version:4,status:'Closed'};
  let generated=false,released=false;
  const subject=()=>({id:8,employee_id:40,employee_name:'Synthetic subject',version:released?3:generated?2:1,released_at:released?'2027-01-01':null,released_summary:released?'Human reviewed summary':null});
  const draft={revision:1,mode:'rules_v2',draft_text:'[check-in:1] official 3 / target 10. Human review required.',evidence:{check_ins_total:1,check_ins:[{source:'check-in:1',date:'2026-12-01',official_actual:3,target:10,reported_actual:4,note:'Synthetic note'}]}};
  await page.route('**/api/review-engine/**',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p.endsWith('/mine'))return route.fulfill({json:{assignments:[],released:[],assignments_has_more:false,released_has_more:false}});
    if(p.endsWith('/cycles'))return route.fulfill({json:{items:[cycle],has_more:false}});
    if(p.endsWith('/cycles/7/subjects'))return route.fulfill({json:{cycle,items:[{...subject(),assigned:1,submitted:1}],has_more:false}});
    if(p.endsWith('/subjects/8'))return route.fulfill({json:{cycle,subject:subject(),assignments:[{id:1,reviewer_name:'Synthetic reviewer',relationship:'Peer',submitted_at:'2027-01-01',strengths:'Confidential evidence',growth:'Growth',evidence:'Example'}],draft:generated?draft:null}});
    if(p.endsWith('/draft')){expect(route.request().postDataJSON()).toEqual({expected_version:1});generated=true;return route.fulfill({status:201,json:{draft,subject_version:2}})}
    if(p.endsWith('/release')){expect(route.request().postDataJSON()).toEqual({expected_version:2,draft_revision:1,summary:'Human reviewed summary',privacy_confirmed:true});released=true;return route.fulfill({json:subject()})}
    return route.fulfill({status:404,json:{detail:'Unexpected fixture request'}});
  });
  await page.goto(base+'/app/goals');await page.getByRole('button',{name:'360 Reviews',exact:true}).click();
  const panel=page.getByRole('region',{name:'HR review administration'});
  await panel.getByRole('button',{name:'Manage cycle'}).click();
  await panel.getByRole('button',{name:'Review evidence'}).click();
  await panel.getByRole('button',{name:'Generate evidence draft'}).click();
  await expect(panel.getByText('Source-cited rules-based synthesis. External AI is not enabled; no automatic rating is generated.')).toBeVisible();
  const release=panel.getByRole('button',{name:'Release reviewed summary'});
  await expect(release).toBeDisabled();
  await panel.getByLabel('Human-reviewed release summary').fill('Human reviewed summary');
  await expect(release).toBeDisabled();
  await panel.getByRole('checkbox',{name:/I verified evidence/}).check();
  await release.click();await expect(panel.getByText('Human reviewed summary',{exact:true})).toBeVisible();
  await expect(release).toHaveCount(0);
});


test('PE3 HR calibration requires an explicit human rating and independent approval',async({page})=>{
  await goalsFixture(page,'hr');
  const c={id:7,title:'Synthetic closed cycle',period_start:'2026-10-01',period_end:'2026-12-31',deadline:'2027-01-10',version:4,status:'Closed'};
  let proposed=false;
  const subject=()=>({id:8,employee_id:40,employee_name:'Synthetic subject',version:proposed?3:2,released_at:null,released_summary:null});
  const draft={revision:1,mode:'rules_v1',draft_text:'Synthetic evidence inventory',evidence:{check_ins_total:0,check_ins:[]}};
  await page.route('**/api/review-engine/**',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p.endsWith('/mine'))return route.fulfill({json:{assignments:[],released:[],assignments_has_more:false,released_has_more:false}});
    if(p.endsWith('/cycles'))return route.fulfill({json:{items:[c],has_more:false}});
    if(p.endsWith('/cycles/7/subjects'))return route.fulfill({json:{cycle:c,items:[{...subject(),assigned:1,submitted:1}],has_more:false}});
    if(p.endsWith('/subjects/8'))return route.fulfill({json:{cycle:c,subject:subject(),assignments:[],draft}});
    return route.fulfill({status:404,json:{detail:'Unexpected fixture request'}});
  });
  await page.route('**/api/calibration/subjects/8*',route=>{
    if(route.request().method()==='POST'){
      expect(route.request().postDataJSON()).toEqual({expected_version:2,draft_revision:1,rating:'Meets expectations',rationale:'Human evidence rationale'});
      proposed=true;return route.fulfill({status:201,json:{id:1}});
    }
    return route.fulfill({json:{items:proposed?[{id:1,revision:1,draft_revision:1,rating:'Meets expectations',status:'Proposed',rationale:'Human evidence rationale',created_by:11,version:1}]:[],has_more:false,subject_version:proposed?3:2,draft_revision:1,cycle_status:'Closed',actor_id:11}});
  });
  await page.goto(base+'/app/goals');await page.getByRole('button',{name:'360 Reviews',exact:true}).click();
  const panel=page.getByRole('region',{name:'HR review administration'});
  await panel.getByRole('button',{name:'Manage cycle'}).click();await panel.getByRole('button',{name:'Review evidence'}).click();
  await panel.getByRole('button',{name:'Open calibration'}).click();
  const cal=panel.getByRole('region',{name:'Calibration decisions'});
  await expect(cal.getByRole('button',{name:'Propose calibration'})).toBeDisabled();
  await cal.getByLabel('Human-selected rating').selectOption('Meets expectations');
  await cal.getByLabel('Calibration rationale and evidence references').fill('Human evidence rationale');
  await cal.getByRole('button',{name:'Propose calibration'}).click();
  await expect(panel.getByText('Calibration updated. Review evidence refreshed.')).toBeVisible();
  await panel.getByRole('button',{name:'Open calibration'}).click();
  await expect(cal.getByText('Awaiting a different authorized HR reviewer.')).toBeVisible();
  await expect(cal.getByText('Evidence draft revision 1')).toBeVisible();
  await expect(cal.getByRole('button',{name:'Approve calibration'})).toHaveCount(0);
});

test('PE3 compensation planning shows planning-only approval and existing grant boundary',async({page})=>{
  await loginFixture(page,'hr');
  let approved=false;
  const plan=()=>({id:9,title:'Synthetic plan',cycle_id:7,effective_date:'2027-02-01',currency:'INR',monthly_budget:'1000.00',planned_monthly_increase:'1000.00',remaining_monthly_budget:'0.00',proposal_count:1,status:approved?'Approved':'Submitted',version:approved?5:4,created_by:3,submitted_by:3,applied_to_payroll:false});
  await page.route('**/api/payroll/**',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p.endsWith('/release-availability'))return route.fulfill({json:{disbursements:false}});
    if(p.endsWith('/access'))return route.fulfill({json:{capabilities:['period.read','compensation.read','run.approve'],own_employee_id:null}});
    if(p.endsWith('/compensation-planning/plans'))return route.fulfill({json:{items:[plan()],has_more:false,actor_id:5,can_manage:false,can_approve:true}});
    if(p.endsWith('/compensation-planning/plans/9'))return route.fulfill({json:{plan:plan(),items:[{id:1,employee_name:'Synthetic employee',revision:1,baseline_gross:'10000.00',proposed_gross:'11000.00',monthly_increase:'1000.00',rationale:'Synthetic business reason'}],events:[],has_more:false,actor_id:5,can_manage:false,can_approve:true,independent_approver:true}});
    if(p.endsWith('/compensation-planning/plans/9/decision')){
      expect(route.request().postDataJSON()).toEqual({expected_version:4,action:'Approved',note:'Independent review'});
      approved=true;return route.fulfill({json:plan()});
    }
    if(p.endsWith('/governance/queue'))return route.fulfill({json:{available:[],approvals:[]}});
    return route.fulfill({json:[]});
  });
  await page.goto(base+'/app/payroll');await page.getByRole('button',{name:'Open compensation planning'}).click();
  const panel=page.getByRole('region',{name:'Compensation planning workspace'});
  await panel.getByRole('button',{name:'View compensation plan'}).click();
  await expect(panel.getByText('Proposed effective date 2027-02-01 · Not applied to payroll')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Approve planning only'})).toBeDisabled();
  await panel.getByLabel('Independent approval note').fill('Independent review');
  await panel.getByRole('button',{name:'Approve planning only'}).click();
  await expect(panel.getByText('Planning-only approval recorded. No salary changed.')).toBeVisible();
  await expect(panel.getByRole('heading',{name:'Synthetic plan · Approved'})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Approve planning only'})).toHaveCount(0);
});

test('HCM identity health is administrator-only and clears stale data on failed refresh', async ({page}) => {
  await loginFixture(page,'admin');
  await page.route('**/api/users', route=>route.fulfill({json:[]}));
  await page.route('**/api/audit-logs?**', route=>route.fulfill({json:[]}));
  let fail=false, reads=0;
  await page.route('**/api/hcm-core/v1/identity/health', route=>{
    reads++;
    if(fail)return route.fulfill({status:403,json:{detail:'Security audit capability required'}});
    return route.fulfill({json:{schema_version:'1.0',mode:'rules_v1',as_of:'2027-01-02T08:00:00Z',
      active_accounts:10,unexpired_sessions:12,failed_logins_24h:5,signals:[
        {code:'inactive_account_session_rows',count:0},{code:'privileged_concurrent_sessions',count:1},
        {code:'repeated_failed_identifiers',count:1},{code:'multiple_concurrent_sessions',count:2},
        {code:'missing_active_employee_link',count:3}]}});
  });
  await page.goto(base+'/app/admin');
  const panel=page.getByRole('region',{name:'Identity health'});
  await expect(panel).toBeVisible();
  expect(reads).toBe(0);
  await panel.getByRole('button',{name:'Run identity health check'}).click();
  await expect(panel.getByText('10 active accounts')).toBeVisible();
  await expect(panel.getByText('Rules only',{exact:false})).toBeVisible();
  fail=true;
  await panel.getByRole('button',{name:'Refresh identity health'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Security audit capability required');
  await expect(panel.getByText('10 active accounts')).toHaveCount(0);
  await loginFixture(page,'employee');
  await page.goto(base+'/app/admin');
  await expect(page.getByRole('region',{name:'Identity health'})).toHaveCount(0);
});

test('HCM organisation catalogue is explicit and versioned; failed refresh clears old coverage',async({page})=>{
  await loginFixture(page,'hr');
  await page.route('**/api/employees**',route=>route.fulfill({json:[]}));
  let rows=[],fail=false,writes=0;
  await page.route('**/api/hcm-core/v1/organisation/health',route=>fail?route.fulfill({status:403,json:{detail:'Organisation capability required'}}):
    route.fulfill({json:{schema_version:'1.0',active_employees:3,catalogue_coverage:[{kind:'department',configured_active:rows.length,recorded_matched:0,recorded_unmatched:3,missing:0}],reporting:{coverage:'complete',valid_links:2,invalid_links:0,cycle_members:2,no_explicit_link:1}}}));
  await page.route('**/api/hcm-core/v1/organisation/catalogue**',async route=>{
    if(route.request().method()==='GET')return route.fulfill({json:{schema_version:'1.0',items:rows,has_more:false}});
    const body=route.request().postDataJSON();writes++;
    if(route.request().method()==='POST'){
      expect(body).toEqual({kind:'department',code:'ENG',name:'Engineering'});
      rows=[{id:1,...body,is_active:true,version:1}];
      return route.fulfill({status:201,json:rows[0]});
    }
    expect(body).toEqual({expected_version:1,name:'Engineering',is_active:false});
    rows=[{...rows[0],is_active:false,version:2}];
    return route.fulfill({json:rows[0]});
  });
  await page.goto(base+'/app/employees');
  const panel=page.getByRole('region',{name:'Organisation configuration'});
  await panel.getByRole('button',{name:'Open organisation configuration'}).click();
  await panel.getByLabel('Stable code').fill('ENG');
  await panel.getByLabel('Catalogue name').fill('Engineering');
  await panel.getByRole('button',{name:'Create catalogue entry'}).click();
  await expect(panel.getByRole('button',{name:'Edit ENG'})).toBeVisible();
  await panel.getByRole('button',{name:'Edit ENG'}).click();
  await panel.getByLabel('Active entry').uncheck();
  await panel.getByRole('button',{name:'Save catalogue version'}).click();
  await expect(panel.getByText('Department · Engineering (ENG) · Archived')).toBeVisible();
  expect(writes).toBe(2);
  fail=true;
  await panel.getByRole('button',{name:'Refresh organisation'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Organisation capability required');
  await expect(panel.getByText('3 active employees',{exact:false})).toHaveCount(0);
});

test('HCM managed journey drafts preview and assign explicitly; task controls respect ownership',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  const employee={id:42,full_name:'Synthetic journey joiner',department:'Operations'};
  const tasks=[{key:'SETUP',title:'Set up account',category:'Setup',due_day:1,owner_role:'hr',prerequisites:[]},
    {key:'LEARN',title:'Read handbook',category:'Culture',due_day:5,owner_role:'employee',prerequisites:['SETUP']}];
  let rows=[],plans=[],assignments=0,previews=0;
  const digest='a'.repeat(64);
  await page.route('**/api/employees/search',route=>route.fulfill({json:[employee]}));
  await page.route('**/api/onboarding',route=>route.fulfill({json:plans}));
  await page.route('**/api/hcm-core/v1/onboarding/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/templates')){
      if(route.request().method()==='GET')return route.fulfill({json:{schema_version:'1.0',items:rows,has_more:false}});
      const body=route.request().postDataJSON();
      expect(body).toEqual({code:'OPS',expected_previous_revision:0,name:'Operations journey',department:'Operations',job:null,tasks});
      rows=[{...body,id:3,revision:1,status:'Draft'}];
      return route.fulfill({status:201,json:rows[0]});
    }
    if(path.endsWith('/publish')){
      rows=[{...rows[0],status:'Published'}];
      return route.fulfill({json:rows[0]});
    }
    if(path.endsWith('/preview')){
      previews++;
      expect(route.request().postDataJSON()).toEqual({template_id:3,employee_id:42});
      return route.fulfill({json:{schema_version:'1.0',template_id:3,employee_id:42,template_name:'Operations journey',template_revision:1,
        department:'Operations',job:'Analyst',join_date:'2027-01-02',preview_digest:digest,
        tasks:tasks.map((t,i)=>({...t,due_date:i?'2027-01-07':'2027-01-03'}))}});
    }
    if(path.endsWith('/assign')){
      assignments++;
      expect(route.request().postDataJSON()).toEqual({template_id:3,employee_id:42,preview_digest:digest,request_key:expect.any(String)});
      plans=[{...onboardingFixture[0],id:7,employee_id:42,employee_name:employee.full_name,progress:0,
        tasks:tasks.map((t,i)=>({...t,id:201+i,phase:'day_30',is_completed:false})),
        journey:{name:'Operations journey',revision:1,tasks:{201:{key:'SETUP',owner_role:'hr',prerequisites:[],can_update:true},
          202:{key:'LEARN',owner_role:'employee',prerequisites:['SETUP'],can_update:false}}}}];
      return route.fulfill({status:201,json:{plan_id:7,assignment_id:1,replayed:false}});
    }
    return route.fulfill({status:404,json:{detail:'Not found'}});
  });
  await page.goto(base+'/app/onboarding');
  const panel=page.getByRole('region',{name:'Journey templates'});
  await panel.getByRole('button',{name:'Open journey templates'}).click();
  await panel.getByLabel('Template code').fill('OPS');
  await panel.getByLabel('Journey name').fill('Operations journey');
  await panel.getByLabel('Department match (optional)').fill('Operations');
  await panel.getByLabel('Task key 1').fill('SETUP');
  await panel.getByLabel('Task title 1').fill('Set up account');
  await panel.getByLabel('Owner role 1').selectOption('hr');
  await panel.getByRole('button',{name:'Add draft task'}).click();
  await panel.getByLabel('Task key 2').fill('LEARN');
  await panel.getByLabel('Task title 2').fill('Read handbook');
  await panel.getByLabel('Category 2').selectOption('Culture');
  await panel.getByLabel('Due day 2').fill('5');
  await panel.getByLabel('Prerequisite keys 2 (comma separated)').fill('SETUP');
  await panel.getByRole('button',{name:'Create draft revision'}).click();
  await panel.getByRole('button',{name:'Publish OPS r1'}).click();
  await panel.getByLabel('Published journey').selectOption('3');
  await panel.getByLabel('Journey employee').selectOption('42');
  await panel.getByRole('button',{name:'Preview journey'}).click();
  await expect(panel.getByText('Read handbook — employee, due 2027-01-07 · after SETUP')).toBeVisible();
  expect(previews).toBe(1);expect(assignments).toBe(0);
  await panel.getByRole('button',{name:'Confirm journey assignment'}).click();
  await expect(panel.getByText('Journey assigned. Existing plans were not replaced.')).toBeVisible();
  await expect(page.getByText('Managed template: Operations journey · revision 1.',{exact:false})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:/Set up account/})).toBeEnabled();
  await expect(page.getByRole('checkbox',{name:/Read handbook/})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Remove Set up account'})).toHaveCount(0);
  expect(assignments).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'employee');
  plans[0].journey.tasks[201].can_update=false;
  plans[0].journey.tasks[202].can_update=true;
  await page.route('**/api/onboarding',route=>route.fulfill({json:plans}));
  await page.reload();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('checkbox',{name:/Set up account/})).toBeDisabled();
  await expect(page.getByRole('checkbox',{name:/Read handbook/})).toBeDisabled();
  plans[0].tasks[0].is_completed=true;
  await page.reload();
  await expect(page.getByRole('checkbox',{name:/Read handbook/})).toBeEnabled();
});


test('HCM exit workflow queue and routing require explicit confirmation and clear stale results',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:[]}));
  const digest='a'.repeat(64);
  let confirmations=0,failed=false;
  let row={id:902,employee_id:42,status:'Open',version:1,ready:false,last_day:'2027-01-02',notice_date:'2026-12-02',notice_days:31,days_remaining:0,
    clearances:[{id:101,category:'Knowledge transfer',department:'Department',status:'Pending',owner_id:null,can_confirm:true}],feedback:[],documents:[],events:[],
    readiness:{ready:false,pending_clearances:['Knowledge transfer'],missing_clearances:[],unexpected_clearances:[],letters:[],last_day_reached:true,independent_reviewer:false,can_complete:false}};
  const register=()=>page.route('**/api/hr-offboarding/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/owners'))return route.fulfill({json:[{id:7,email:'fixture-manager@example.invalid',role:'manager'}]});
    if(path.endsWith('/cases'))return route.fulfill({json:[row]});
    if(path.endsWith('/workflow/v1'))return failed?route.fulfill({status:403,json:{detail:'Workflow access unavailable'}}):route.fulfill({json:{schema_version:'1.0',as_of:'2027-01-02',has_more:false,items:[
      {case_id:902,employee_id:42,version:row.version,status:'Open',last_day:'2027-01-02',days_remaining:0,deadline_state:'due_within_seven_days',
      pending_clearances:1,unassigned_clearances:confirmations?0:1,unavailable_owners:0,letters_outstanding:2,next_action:'Assign or review clearance owners'}]}});
    if(path.endsWith('/preview'))return route.fulfill({json:{schema_version:'1.0',case_id:902,version:row.version,preview_digest:digest,
      suggestions:[{clearance_id:101,category:'Knowledge transfer',owner_id:7,owner_email:'fixture-manager@example.invalid',source:'explicit_reporting_link'}],
      manual_clearances:['Asset return']}});
    if(path.endsWith('/confirm')){
      expect(route.request().postDataJSON()).toEqual({expected_version:1,preview_digest:digest});
      confirmations++;row={...row,version:2,clearances:[{...row.clearances[0],owner_id:7}]};
      return route.fulfill({json:{schema_version:'1.0',case_id:902,version:2,routed_count:1}});
    }
    return route.fulfill({json:row});
  });
  await register();
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Offboarding',exact:true}).click();
  const queue=page.getByRole('region',{name:'Exit workflow monitor'});
  await queue.getByRole('button',{name:'Open workflow queue'}).click();
  await expect(queue.getByText('Case #902 · Within seven days')).toBeVisible();
  await queue.getByRole('button',{name:'Review workflow case #902'}).click();
  const routing=page.getByRole('region',{name:'Clearance routing'});
  await routing.getByRole('button',{name:'Preview clearance routing'}).click();
  await expect(routing.getByText('fixture-manager@example.invalid · Explicit reporting manager')).toBeVisible();
  await expect(routing.getByText('Manual owner selection: Asset return')).toBeVisible();
  expect(confirmations).toBe(0);
  await routing.getByRole('button',{name:'Confirm suggested owners'}).click();
  await expect(page.getByText('1 suggested owner assigned. No accounts or payments changed.')).toBeVisible();
  expect(confirmations).toBe(1);
  await expect(queue.getByText('Case information changed. Refresh the workflow queue.')).toBeVisible();
  failed=true;
  await queue.getByRole('button',{name:'Refresh workflow queue'}).click();
  await expect(queue.getByRole('alert')).toHaveText('Workflow access unavailable');
  await expect(queue.getByRole('button',{name:'Review workflow case #902'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  await register();
  await page.reload();
  await page.getByRole('button',{name:'Offboarding',exact:true}).click();
  await expect(queue).toHaveCount(0);
  await expect(routing).toHaveCount(0);
});


test('HCM policy knowledge returns cited current passages, removes stale evidence and opens the source',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await policyFixture(page,'employee');
  let denied=false,requests=0;
  await page.route('**/api/compliance/knowledge/v1/search',route=>{
    requests++;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({question:denied?'workplace conduct again':'workplace conduct'});
    if(denied)return route.fulfill({status:403,json:{detail:'Policy knowledge access unavailable'}});
    return route.fulfill({json:{schema_version:'1.0',mode:'extractive_rules_v1',scope:'current_published_only',status:'matches',
      items:[{policy_id:1,code:'WORKPLACE',revision:1,title:'Workplace conduct',category:'Conduct',excerpt:'Read the synthetic conduct policy.',excerpt_start:0,excerpt_end:34,match_type:'passage_match'}]}});
  });
  await page.goto(base+'/app/compliance');
  await page.getByRole('button',{name:'Policy knowledge base',exact:true}).click();
  let panel=page.getByRole('region',{name:'Policy knowledge base'});
  await panel.getByLabel('Policy question').fill('workplace conduct');
  expect(requests).toBe(0);
  await panel.getByRole('button',{name:'Search policy evidence'}).click();
  await expect(panel.getByText('Read the synthetic conduct policy.')).toBeVisible();
  await expect(panel.getByText('WORKPLACE · Revision 1')).toBeVisible();
  denied=true;
  await panel.getByLabel('Policy question').fill('workplace conduct again');
  await expect(panel.getByText('Read the synthetic conduct policy.')).toHaveCount(0);
  await panel.getByRole('button',{name:'Search policy evidence'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Policy knowledge access unavailable');
  await expect(panel.getByRole('button',{name:'Open source WORKPLACE r1'})).toHaveCount(0);
  denied=false;
  await panel.getByLabel('Policy question').fill('workplace conduct');
  await panel.getByRole('button',{name:'Search policy evidence'}).click();
  await panel.getByRole('button',{name:'Open source WORKPLACE r1'}).click();
  const details=page.getByRole('region',{name:'Policy details'});
  await expect(details.getByText('Read the synthetic conduct policy.')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.route('**/api/compliance/access',route=>route.fulfill({json:{role:'employee',can_manage:false,can_acknowledge:false}}));
  await page.reload();
  await expect(page.getByText('No active linked employee profile.',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Policy knowledge base',exact:true})).toHaveCount(0);
});


test('HCM IT assets explicit issue and own receipt controls preserve custody boundaries',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await loginFixture(page,'hr');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'all'}:[]}));
  let asset=null,role='hr',issued=0,acknowledged=0;
  const register=()=>page.route('**/api/hcm-core/v1/assets/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/access'))return route.fulfill({json:{schema_version:'1.0',can_manage:role==='hr',can_read_own:role==='employee'}});
    if(path.endsWith('/eligible'))return route.fulfill({json:{schema_version:'1.0',items:[{id:42,name:'Synthetic joiner',employee_code:'SYN-42'}],has_more:false}});
    if(path.endsWith('/inventory')){
      if(route.request().method()==='POST'){
        expect(route.request().postDataJSON()).toEqual({tag:'SYN-LAPTOP',name:'Synthetic laptop',category:'Laptop',serial_number:'SYN-PRIVATE'});
        asset={id:1,...route.request().postDataJSON(),version:1,status:'Available',custody:null,integrity_ok:true};
        return route.fulfill({status:201,json:asset});
      }
      return route.fulfill({json:{schema_version:'1.0',items:asset?[asset]:[],has_more:false}});
    }
    if(path.endsWith('/assign')){
      expect(route.request().postDataJSON()).toEqual({expected_version:1,employee_id:42,expected_return_date:null,confirmed:true});
      issued++;asset={...asset,version:2,status:'Assigned',custody:{id:11,employee_id:42,employee_name:'Synthetic joiner',issued_at:'2027-01-02T00:00:00Z',acknowledged_at:null}};
      return route.fulfill({json:asset});
    }
    if(path.endsWith('/mine'))return route.fulfill({json:{schema_version:'1.0',has_more:false,items:[{id:11,asset_tag:'SYN-LAPTOP',asset_name:'Synthetic laptop',category:'Laptop',asset_version:acknowledged?3:2,issued_at:'2027-01-02T00:00:00Z',acknowledged_at:acknowledged?'2027-01-02T01:00:00Z':null,returned_at:null}]}});
    if(path.endsWith('/acknowledge')){
      expect(route.request().postDataJSON()).toEqual({expected_version:2,confirmed:true});acknowledged++;
      return route.fulfill({json:{schema_version:'1.0',custody_id:11,asset_version:3,acknowledged_at:'2027-01-02T01:00:00Z'}});
    }
    return route.fulfill({status:404,json:{detail:'Unavailable'}});
  });
  await register();
  await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'IT Assets',exact:true}).click();
  const workspace=page.getByRole('region',{name:'IT asset workspace'});
  const registerForm=workspace.getByRole('region',{name:'Register asset'});
  await registerForm.getByLabel('Asset tag',{exact:true}).fill('SYN-LAPTOP');
  await registerForm.getByLabel('Asset name').fill('Synthetic laptop');
  await registerForm.getByLabel('Serial number (optional)').fill('SYN-PRIVATE');
  await registerForm.getByRole('button',{name:'Register asset'}).click();
  await expect(workspace.getByText('Asset registered.')).toBeVisible();
  const detail=workspace.getByRole('region',{name:'Asset details'});
  await detail.getByLabel('Find employee name or code').fill('Synthetic');
  await detail.getByRole('button',{name:'Search employees'}).click();
  await detail.getByLabel('Custody employee').selectOption('42');
  await expect(detail.getByRole('button',{name:'Confirm asset assignment'})).toBeDisabled();
  await detail.getByLabel('I confirm physical handover to the selected employee.').check();
  await detail.getByRole('button',{name:'Confirm asset assignment'}).click();
  await expect(workspace.getByText('Asset custody recorded.')).toBeVisible();
  await expect(detail.getByText('Receipt: Pending')).toBeVisible();
  expect(issued).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  role='employee';
  await loginFixture(page,'employee');
  await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:'own'}:[]}));
  await register();
  await page.reload();await page.getByRole('button',{name:'IT Assets',exact:true}).click();
  await expect(workspace.getByText('Receipt pending')).toBeVisible();
  await expect(registerForm).toHaveCount(0);
  await expect(workspace.getByText('SYN-PRIVATE',{exact:false})).toHaveCount(0);
  await expect(workspace.getByRole('button',{name:'Acknowledge asset receipt'})).toBeDisabled();
  await workspace.getByLabel('I confirm I received this asset.').check();
  await workspace.getByRole('button',{name:'Acknowledge asset receipt'}).click();
  await expect(workspace.getByText('Receipt acknowledged',{exact:true})).toBeVisible();
  expect(acknowledged).toBe(1);
});

test('HCM benefits plan publication and employee enrollment require explicit decisions',async({page})=>{
  await page.setViewportSize({width:375,height:900});
  let role='hr',plan=null,requested=0,decision=0,enrollment=null;
  const register=()=>page.route('**/api/hcm-core/v1/benefits/**',route=>{
    const path=new URL(route.request().url()).pathname,method=route.request().method();
    const list=items=>route.fulfill({json:{schema_version:'1.0',items,has_more:false}});
    if(path.endsWith('/access'))return route.fulfill({json:{schema_version:'1.0',can_manage:role==='hr',can_enroll:role==='employee'}});
    if(path.endsWith('/plans')){
      if(method==='POST'){
        const body=route.request().postDataJSON();expect(body.code).toBe('SYN-WELL');expect(body.name).toBe('Synthetic wellbeing');expect(body.expected_previous_revision).toBe(0);
        plan={id:4,...body,revision:1,status:'Draft',window:'Open'};
        return route.fulfill({status:201,json:plan});
      }
      return list(plan?[plan]:[]);
    }
    if(path.endsWith('/transition')){
      expect(route.request().postDataJSON()).toEqual({expected_revision:1,action:'publish'});
      plan={...plan,status:'Published'};return route.fulfill({json:plan});
    }
    if(path.endsWith('/eligible'))return list(plan?[{...plan,can_request:!requested,active_enrollment:enrollment?.status||null}]:[]);
    if(path.endsWith('/request')){
      expect(route.request().postDataJSON()).toEqual({expected_revision:1,confirmed:true});requested++;
      enrollment={id:21,plan_name:plan.name,code:plan.code,plan_year:plan.plan_year,plan_revision:1,version:1,status:'Pending',effective_start:plan.effective_start,effective_end:plan.effective_end,employee_id:42,employee_name:'Synthetic joiner',can_decide:true,can_approve:true};
      return route.fulfill({status:201,json:enrollment});
    }
    if(path.endsWith('/mine')||path.endsWith('/enrollments'))return list(enrollment?[enrollment]:[]);
    if(path.endsWith('/decision')){
      expect(route.request().postDataJSON()).toEqual({expected_version:1,action:'Approve',reason:'Eligibility verified'});
      decision++;enrollment={...enrollment,version:2,status:'Approved',can_decide:true,can_approve:false,decision_reason:'Eligibility verified'};
      return route.fulfill({json:enrollment});
    }
    return route.fulfill({status:404,json:{detail:'Unavailable'}});
  });
  const hrFixture=async()=>{await loginFixture(page,role);await page.route('**/api/hr-operations/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/summary')?{total:0,by_status:{},scope:role==='hr'?'all':'own'}:[]}));await register();};
  await hrFixture();await page.goto(base+'/app/hr-operations');
  await page.getByRole('button',{name:'Benefits',exact:true}).click();
  const panel=page.getByRole('region',{name:'Benefits workspace'}),form=panel.getByRole('region',{name:'Create benefit plan'});
  await form.getByLabel('Plan code').fill('SYN-WELL');
  await form.getByLabel('Plan name').fill('Synthetic wellbeing');
  await form.getByLabel('Plan description').fill('Synthetic plan for acceptance testing.');
  await form.getByRole('button',{name:'Create benefit draft'}).click();
  await expect(panel.getByText('Benefit plan draft created.')).toBeVisible();
  page.once('dialog',d=>d.accept());
  await panel.getByRole('button',{name:'Publish SYN-WELL r1'}).click();
  await expect(panel.getByText('Benefit plan published.')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  role='employee';await hrFixture();await page.reload();await page.getByRole('button',{name:'Benefits',exact:true}).click();
  await expect(panel.getByText('Synthetic wellbeing',{exact:true})).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'Request enrollment'})).toBeDisabled();
  expect(requested).toBe(0);
  await panel.getByLabel('I request this internal benefit enrollment.').check();
  await panel.getByRole('button',{name:'Request enrollment'}).click();
  await expect(panel.getByText('Enrollment request recorded.')).toBeVisible();
  await panel.getByRole('button',{name:'My enrollments'}).click();
  await expect(panel.getByText('SYN-WELL',{exact:false})).toBeVisible();
  expect(requested).toBe(1);
  role='hr';await hrFixture();await page.reload();await page.getByRole('button',{name:'Benefits',exact:true}).click();
  await panel.getByRole('button',{name:'Enrollment review'}).click();
  await panel.getByLabel('Enrollment decision').selectOption('Approve');
  await panel.getByLabel('Decision reason').fill('Eligibility verified');
  await panel.getByRole('button',{name:'Confirm enrollment decision'}).click();
  await expect(panel.getByText('Enrollment decision recorded.')).toBeVisible();
  expect(decision).toBe(1);
});

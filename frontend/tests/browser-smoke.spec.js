import { test, expect } from '@playwright/test';
const base = 'http://127.0.0.1:5173';
const period = {transitions:1,resolutions:1,reopenings:0,mean_action_hours:24,duration_samples:1};
async function loginFixture(page,role) {
  await page.addInitScript(()=>sessionStorage.setItem('humavelios_access_token','synthetic-test-only'));
  await page.route('**/api/**', async route=>{
    const path = new URL(route.request().url()).pathname;
    const payload = path.endsWith('/auth/me') ? {email:role+'@example.com',role,sub:'1'} :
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

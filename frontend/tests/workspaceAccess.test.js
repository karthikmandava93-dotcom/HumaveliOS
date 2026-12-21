import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessWorkspace, WORKSPACE_ACCESS } from '../src/lib/workspaceAccess.js';

const expected = {
  admin: ['/', '/friction-radar', '/action-centre', '/impact', '/onboarding', '/goals', '/hr-operations', '/payroll', '/attendance-leave', '/compliance', '/pulse', '/analytics', '/admin'],
  hr: ['/', '/friction-radar', '/action-centre', '/impact', '/employees', '/onboarding', '/recruitment', '/goals', '/hr-operations', '/payroll', '/attendance-leave', '/compliance', '/pulse', '/analytics'],
  manager: ['/', '/friction-radar', '/action-centre', '/impact', '/employees', '/onboarding', '/goals', '/hr-operations', '/payroll', '/attendance-leave', '/compliance', '/pulse', '/analytics'],
  employee: ['/', '/onboarding', '/goals', '/hr-operations', '/payroll', '/attendance-leave', '/compliance', '/pulse'],
};
for (const [role, routes] of Object.entries(expected)) {
  test(role + ' module access matrix', () => {
    const allowed = routes.map(route => route === '/' ? '/app' : '/app' + route);
    for (const route of Object.keys(WORKSPACE_ACCESS)) {
      assert.equal(canAccessWorkspace(role, route), allowed.includes(route), role + ' ' + route);
    }
    assert.equal(canAccessWorkspace(role, '/app/unknown'), false);
  });
}
test('anonymous and unknown roles denied', () => {
  for (const role of [undefined, null, '', 'superuser']) {
    for (const route of Object.keys(WORKSPACE_ACCESS)) assert.equal(canAccessWorkspace(role, route), false);
  }
});
test('trailing slashes preserve authorization', () => {
  assert.equal(canAccessWorkspace('hr', '/app/employees/'), true);
  assert.equal(canAccessWorkspace('admin', '/app/employees/'), false);
});

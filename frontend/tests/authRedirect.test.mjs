import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminPath,
  getDefaultAdminLandingPath,
  hasDualPortalAccess,
  isAdminPortalRole,
  resolveAdminPostAuthDestination,
  resolvePostAuthDestination,
  sanitizeReturnPath,
} from '../src/utils/authRedirect.ts';

describe('authRedirect dual-portal & RBAC routing', () => {
  it('identifies Founder/Admin dual-portal access strictly from backend availablePortals or admin roles', () => {
    assert.equal(hasDualPortalAccess({ availablePortals: ['CUSTOMER', 'ADMIN'], roles: ['ADMIN', 'USER'] }), true);
    assert.equal(hasDualPortalAccess({ availablePortals: ['CUSTOMER'], roles: ['USER'] }), false);
    assert.equal(hasDualPortalAccess({ availablePortals: ['ADMIN'], roles: ['SUPPORT'] }), false);
    assert.equal(isAdminPortalRole(['USER']), false);
    assert.equal(isAdminPortalRole(['ADMIN']), true);
    assert.equal(isAdminPortalRole(['CONTENT_MANAGER']), true);
  });

  it('routes verified Founder on /login to /portal-select and normal USER to /dashboard', () => {
    assert.equal(
      resolvePostAuthDestination({
        onboardingCompleted: true,
        roles: ['ADMIN', 'USER'],
        availablePortals: ['CUSTOMER', 'ADMIN'],
      }),
      '/portal-select',
    );
    assert.equal(
      resolvePostAuthDestination({
        onboardingCompleted: true,
        roles: ['USER'],
        availablePortals: ['CUSTOMER'],
      }),
      '/dashboard',
    );
    assert.equal(
      resolvePostAuthDestination({
        onboardingCompleted: false,
        roles: ['USER'],
        availablePortals: ['CUSTOMER'],
      }),
      '/onboarding',
    );
  });

  it('blocks normal USER from deep-linking into /admin or /portal-select', () => {
    assert.equal(
      resolvePostAuthDestination({
        requestedFrom: '/admin/billing',
        onboardingCompleted: true,
        roles: ['USER'],
        availablePortals: ['CUSTOMER'],
      }),
      '/dashboard',
    );
    assert.equal(
      resolveAdminPostAuthDestination({
        requestedFrom: '/admin',
        roles: ['USER'],
      }),
      '/dashboard',
    );
    assert.equal(canAccessAdminPath('/admin', ['USER']), false);
  });

  it('enforces least-privilege landing paths and route checks for CONTENT_MANAGER and SUPPORT', () => {
    assert.equal(getDefaultAdminLandingPath(['CONTENT_MANAGER']), '/admin/content');
    assert.equal(getDefaultAdminLandingPath(['SUPPORT']), '/admin/support');
    assert.equal(canAccessAdminPath('/admin/content', ['CONTENT_MANAGER']), true);
    assert.equal(canAccessAdminPath('/admin/billing', ['CONTENT_MANAGER']), false);
    assert.equal(canAccessAdminPath('/admin/support', ['SUPPORT']), true);
    assert.equal(canAccessAdminPath('/admin/system-health', ['SUPPORT']), false);
    assert.equal(canAccessAdminPath('/admin/system-health', ['ADMIN']), true);
  });

  it('blocks open redirects and auth-only loops', () => {
    assert.equal(sanitizeReturnPath('https://evil.example/phish'), null);
    assert.equal(sanitizeReturnPath('//evil.example/phish'), null);
    assert.equal(sanitizeReturnPath('/login'), null);
    assert.equal(sanitizeReturnPath('/admin/login'), null);
    assert.equal(sanitizeReturnPath('/portal-select'), null);
    assert.equal(sanitizeReturnPath('/admin/system-health'), '/admin/system-health');
  });
});

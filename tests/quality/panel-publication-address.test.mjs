import assert from 'node:assert/strict';
import test from 'node:test';
import { previewPublicationAddress, validPublicationSubdomain } from '../../apps/admin/src/app/sites/named-publication-address.ts';

const zone = { id: 'fixture', name: 'example.test' };
test('website publication keeps support for a root address', () => {
  assert.equal(previewPublicationAddress(zone, ''), 'https://example.test');
});
test('remote administration requires a dedicated subdomain', () => {
  assert.equal(previewPublicationAddress(zone, '', true), null);
  assert.equal(previewPublicationAddress(zone, 'PaNeL', true), 'https://panel.example.test');
  assert.equal(previewPublicationAddress(undefined, 'panel', true), null);
  for (const value of ['-panel', 'panel-', 'host.path', 'panel:8080', 'a'.repeat(64)]) {
    assert.equal(validPublicationSubdomain(value, true), false);
  }
});

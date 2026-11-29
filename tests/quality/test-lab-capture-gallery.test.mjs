import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from '../../scripts/test-lab/capture-gallery.mjs';

test('gallery preserves bounded capture links, warnings and escaped metadata', () => {
  const html = gallery({
    captures: [
      {
        route: '<route>',
        viewport: 'mobile',
        navigationMode: 'spa',
        file: 'sitefiles-mobile.png',
        middleFile: 'sitefiles-mobile-middle.png',
        geometry: { horizontalOverflow: 0, unlabeledControls: 0, tabOverlapCases: 0 },
        jsErrors: 0,
        bottomError: 'Missing <bottom>',
      },
    ],
  });
  assert.ok(html.includes('&lt;route&gt; · mobile'));
  assert.ok(html.includes('SPA route, overflow 0px'));
  assert.ok(html.includes('href="sitefiles-mobile.png"'));
  assert.ok(html.includes('href="sitefiles-mobile-middle.png"'));
  assert.ok(html.includes('Capture incomplete: Missing &lt;bottom&gt;'));
  assert.ok(!html.includes('<route>'));
  assert.ok(!html.includes('href="undefined"'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  finishLoadingObservation,
  installLoadingObservation,
} from '../../scripts/test-lab/loading-observation.mjs';

test('loading observation counts only visible fixed markers and stops on finish', () => {
  let now = 0;
  let callback;
  let clears = 0;
  const statuses = [];
  const skeletons = [];
  const marker = (textContent, shown = true) => ({
    textContent,
    getClientRects: () => (shown ? [{}] : []),
  });
  const context = {
    win: {
      setInterval(fn, ms) {
        assert.equal(ms, 50);
        callback = fn;
        return 1;
      },
      clearInterval() {
        clears++;
      },
      getComputedStyle: () => ({ visibility: 'visible' }),
    },
    doc: {
      querySelectorAll(selector) {
        if (selector === '[role="status"]') return statuses;
        if (selector === '[data-hosting-loading]') return skeletons;
        return [];
      },
    },
    clock: {
      now: () => now,
      getEntriesByType: () => [
        { responseStart: 10, responseEnd: 20, domContentLoadedEventEnd: 30 },
      ],
    },
  };
  installLoadingObservation(context);
  statuses.push(
    marker('Loading page…'),
    marker('private content'),
    marker('Loading traffic…', false),
  );
  skeletons.push(marker('private content'));
  now = 50;
  callback();
  statuses.length = 0;
  skeletons.length = 0;
  now = 100;
  callback();
  const result = finishLoadingObservation(context);
  assert.equal(clears, 1);
  assert.equal(result.samples, 3);
  assert.deepEqual(result.marks.rootFallback, { samples: 1, firstMs: 50, lastMs: 50 });
  assert.equal(result.marks.hostingSkeleton.samples, 1);
  assert.equal(result.marks.trafficLoading.samples, 0);
  assert.equal(result.documentTiming.responseEndMs, 20);
  assert.equal(JSON.stringify(result).includes('private content'), false);
  installLoadingObservation(context);
  now = 20100;
  callback();
  assert.equal(clears, 2);
});

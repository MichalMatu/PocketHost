/** Browser-only bounded observation; records fixed marker counts, never page content or URLs. */
export function installLoadingObservation(context = {}) {
  const win = context.win ?? globalThis.window;
  const doc = context.doc ?? globalThis.document;
  const clock = context.clock ?? globalThis.performance;
  if (win.__pockethostLabLoading) win.__pockethostLabLoading.stop();
  const started = clock.now();
  const marks = {
    rootFallback: { samples: 0, firstMs: null, lastMs: null },
    routeProgress: { samples: 0, firstMs: null, lastMs: null },
    hostingSkeleton: { samples: 0, firstMs: null, lastMs: null },
    trafficLoading: { samples: 0, firstMs: null, lastMs: null },
  };
  let samples = 0;
  let timer = null;
  const visible = (el) =>
    el.getClientRects().length > 0 && win.getComputedStyle(el).visibility === 'visible';
  const any = (selector, predicate = () => true) =>
    Array.from(doc.querySelectorAll(selector)).some((el) => visible(el) && predicate(el));
  const status = (label) => any('[role="status"]', (el) => el.textContent.trim() === label);
  const stop = () => {
    if (timer !== null) win.clearInterval(timer);
    timer = null;
  };
  const sample = () => {
    const ms = Math.round(clock.now() - started);
    const states = {
      rootFallback: status('Loading page…'),
      routeProgress: any('[role="progressbar"][aria-label="Loading page"]'),
      hostingSkeleton: any('[data-hosting-loading]'),
      trafficLoading: status('Loading traffic…'),
    };
    samples++;
    for (const [key, active] of Object.entries(states)) {
      if (!active) continue;
      const mark = marks[key];
      mark.samples++;
      mark.firstMs ??= ms;
      mark.lastMs = ms;
    }
    if (ms >= 20000 || samples >= 401) stop();
  };
  win.__pockethostLabLoading = {
    stop,
    finish() {
      stop();
      return { intervalMs: 50, samples, elapsedMs: Math.round(clock.now() - started), marks };
    },
  };
  timer = win.setInterval(sample, 50);
  sample();
}

export function finishLoadingObservation(context = {}) {
  const win = context.win ?? globalThis.window;
  const clock = context.clock ?? globalThis.performance;
  const observation = win.__pockethostLabLoading?.finish() ?? null;
  if (!observation) return null;
  const nav = clock.getEntriesByType('navigation')[0];
  return {
    ...observation,
    documentTiming: nav
      ? {
          responseStartMs: Math.round(nav.responseStart),
          responseEndMs: Math.round(nav.responseEnd),
          domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
        }
      : null,
  };
}

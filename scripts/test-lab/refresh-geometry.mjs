/** Text-free per-frame regression measurement, including shifts after user input. */
export function installRefreshGeometry(context = {}) {
  const win = context.win ?? globalThis.window;
  const doc = context.doc ?? globalThis.document;
  win.__pockethostRefreshGeometry?.finish();
  const selector =
    '[data-slot="sidebar-inset"] :is([data-slot="card"],[role="tablist"],[data-slot="card-title"],h2,h3,input,select,textarea,figure,pre,details)';
  const rect = (node) => {
    if (!node.isConnected) return null;
    const r = node.getBoundingClientRect();
    const style = win.getComputedStyle(node);
    if (r.width <= 2 || r.height <= 2 || style.visibility === 'hidden') return null;
    return [r.left + win.scrollX, r.top + win.scrollY, r.width, r.height];
  };
  const anchors = Array.from(doc.querySelectorAll(selector))
    .map((node) => ({ node, box: rect(node) }))
    .filter((entry) => entry.box)
    .slice(0, 250);
  let frame = null;
  let samples = 0;
  let maxDeltaPx = 0;
  let maxMissing = 0;
  let shiftScore = 0;
  let shifts = 0;
  let finished = false;
  const observer = win.PerformanceObserver?.supportedEntryTypes?.includes('layout-shift')
    ? new win.PerformanceObserver((list) => record(list.getEntries()))
    : null;
  function record(entries) {
    for (const entry of entries) {
      // CLS normally excludes recent input; a Refresh regression must not.
      shiftScore += entry.value;
      shifts++;
    }
  }
  observer?.observe({ type: 'layout-shift', buffered: false });
  function sample() {
    samples++;
    let missing = 0;
    for (const entry of anchors) {
      const current = rect(entry.node);
      if (!current) {
        missing++;
        continue;
      }
      for (let i = 0; i < 4; i++)
        maxDeltaPx = Math.max(maxDeltaPx, Math.abs(current[i] - entry.box[i]));
    }
    maxMissing = Math.max(maxMissing, missing);
  }
  function tick() {
    if (finished) return;
    sample();
    frame = win.requestAnimationFrame(tick);
  }
  win.__pockethostRefreshGeometry = {
    finish() {
      if (!finished) {
        finished = true;
        if (frame !== null) win.cancelAnimationFrame(frame);
        sample();
        if (observer) {
          record(observer.takeRecords());
          observer.disconnect();
        }
      }
      return {
        anchors: anchors.length,
        samples,
        maxDeltaPx: Math.round(maxDeltaPx * 10) / 10,
        maxMissing,
        layoutShiftSupported: Boolean(observer),
        shiftScore: Math.round(shiftScore * 10000) / 10000,
        shifts,
      };
    },
  };
  tick();
}

export function finishRefreshGeometry(context = {}) {
  const win = context.win ?? globalThis.window;
  return win.__pockethostRefreshGeometry?.finish() ?? null;
}

export function qualifiesRefresh(geometry, replayed, unknown, writes) {
  return (
    !!geometry &&
    geometry.anchors > 0 &&
    geometry.samples >= 3 &&
    geometry.layoutShiftSupported &&
    geometry.maxDeltaPx <= 2 &&
    geometry.maxMissing === 0 &&
    geometry.shiftScore <= 0.02 &&
    replayed > 0 &&
    unknown === 0 &&
    writes === 0
  );
}

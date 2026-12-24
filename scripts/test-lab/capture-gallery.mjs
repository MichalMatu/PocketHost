import { captureWarnings } from './capture-warnings.mjs';

const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );

export function gallery(report) {
  const cards = report.captures
    .map((c) => {
      const label = c.route + ' · ' + c.viewport;
      const warnings = captureWarnings(c);
      const stats =
        (c.navigationMode === 'spa' ? 'SPA route' : 'HTTP ' + c.status) +
        ', overflow ' +
        (c.geometry?.horizontalOverflow ?? '?') +
        'px, unlabeled controls ' +
        (c.geometry?.unlabeledControls ?? '?') +
        ', tab overlap cases ' +
        (c.geometry?.tabOverlapCases ?? '?') +
        ', JS errors ' +
        c.jsErrors;
      return (
        '<article><h2>' +
        escapeHtml(label) +
        '</h2><p>' +
        escapeHtml(stats) +
        '</p>' +
        (warnings.length
          ? '<p>Capture incomplete: ' + escapeHtml(warnings.join('; ')) + '</p>'
          : '') +
        (c.file
          ? '<a href="' +
            escapeHtml(c.file) +
            '"><img src="' +
            escapeHtml(c.file) +
            '" loading="lazy"/></a>'
          : '') +
        (c.middleFile
          ? '<p>Middle viewport · same route</p><a href="' +
            escapeHtml(c.middleFile) +
            '"><img src="' +
            escapeHtml(c.middleFile) +
            '" loading="lazy"/></a>'
          : '') +
        (c.bottomFile
          ? '<p>Bottom viewport · same route</p><a href="' +
            escapeHtml(c.bottomFile) +
            '"><img src="' +
            escapeHtml(c.bottomFile) +
            '" loading="lazy"/></a>'
          : '') +
        (c.mobileMenuFile
          ? '<p>Mobile navigation · UI only</p><a href="' +
            escapeHtml(c.mobileMenuFile) +
            '"><img src="' +
            escapeHtml(c.mobileMenuFile) +
            '" loading="lazy"/></a>'
          : '') +
        (c.commandSearchFile
          ? '<p>Command search · UI only</p><a href="' +
            escapeHtml(c.commandSearchFile) +
            '"><img src="' +
            escapeHtml(c.commandSearchFile) +
            '" loading="lazy"/></a>'
          : '') +
        (c.createPanelFile
          ? '<p>Node create panel · UI only, no submission</p><a href="' +
            escapeHtml(c.createPanelFile) +
            '"><img src="' +
            escapeHtml(c.createPanelFile) +
            '" loading="lazy"/></a>'
          : '') +
        '</article>'
      );
    })
    .join('\n');
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>PocketHost Test Lab</title>' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font:15px system-ui;background:#101827;color:#f1f5f9;margin:24px}' +
    'main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}' +
    'article{padding:16px;background:#263344;border-radius:12px;min-width:0}' +
    'img{max-width:100%;border:1px solid #789}p{color:#cbd5e1}</style>' +
    '<h1>PocketHost Test Lab — local only</h1><main>' +
    cards +
    '</main></html>'
  );
}

// Owner-reviewed teaching applications, never part of PocketHost runtime.
export const hostingDemoPaths = new Set(
  [
    'README.md',
    'kostka/index.html',
    'koszyk/page.html',
    'koszyk/requirements.txt',
    'koszyk/server.py',
    'pomodoro/index.html',
    'pomodoro/package-lock.json',
    'pomodoro/package.json',
    'pomodoro/server.mjs',
  ].map((file) => 'tests/fixtures/hosting-demo/' + file),
);

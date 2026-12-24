import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewPythonDataSelection } from '../../src/shared/python-data-selection.ts';

const http = {
  hostEnvironment: 'HOST',
  portEnvironment: 'PORT',
  readinessPath: '/health',
};

const files = ['server.py', 'app/server.py', 'web/index.html', 'requirements.txt'];

test('supports explicit paths and a SQLite URL relative to owned data', () => {
  const selection = {
    layout: 'environment',
    bindings: [
      { environment: 'DATA_DIR', path: 'db', format: 'path' },
      { environment: 'DATABASE_URL', path: 'db/app.db', format: 'sqlite-url' },
      { environment: 'STORAGE_DIR', path: 'storage', format: 'path' },
    ],
  };
  assert.deepEqual(reviewPythonDataSelection(files, 'debian12-arm64', http, selection), selection);
});

test('allows an explicit empty data mapping for a stateless native app', () => {
  const selection = { layout: 'environment', bindings: [] };
  assert.deepEqual(reviewPythonDataSelection(files, 'termux-native', http, selection), selection);
});

test('supports fixed relative SQLite and media state only in the Debian working root', () => {
  const selection = {
    layout: 'persistent-working-root',
    paths: ['app.db', 'app.db-wal', 'app.db-shm', 'private', 'public'],
  };
  assert.deepEqual(reviewPythonDataSelection(files, 'debian12-arm64', http, selection), selection);
  assert.throws(() => reviewPythonDataSelection(files, 'termux-native', http, selection));
});

test('rejects state colliding with top-level bound release source entries', () => {
  for (const path of ['server.py', 'app/data.db', 'web/uploads', 'requirements.txt']) {
    assert.throws(() =>
      reviewPythonDataSelection(files, 'debian12-arm64', http, {
        layout: 'persistent-working-root',
        paths: [path],
      }),
    );
  }
});

test('rejects invalid relative paths in either layout', () => {
  for (const path of ['', '/db', '../db', 'a/../db', 'a//db', 'a\\db', './db']) {
    assert.throws(() =>
      reviewPythonDataSelection(files, 'debian12-arm64', http, {
        layout: 'persistent-working-root',
        paths: [path],
      }),
    );
    assert.throws(() =>
      reviewPythonDataSelection(files, 'debian12-arm64', http, {
        layout: 'environment',
        bindings: [{ environment: 'DATA_DIR', path, format: 'path' }],
      }),
    );
  }
});

test('rejects duplicate or HTTP-conflicting environment mappings', () => {
  for (const environment of ['PORT', 'HOST', 'DATA_DIR', 'bad-name']) {
    assert.throws(() =>
      reviewPythonDataSelection(files, 'debian12-arm64', http, {
        layout: 'environment',
        bindings: [
          { environment: 'DATA_DIR', path: 'db', format: 'path' },
          { environment, path: 'storage', format: 'path' },
        ],
      }),
    );
  }
});

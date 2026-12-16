import { copyFileSync, cpSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { absent } from './node-runit-storage.ts';
import { privateRoot } from './hosting-deletion-tree.ts';
import { StaticProjectArchive } from './site-project-archive.ts';
import { countStaticRelease } from './site-fleet-counts.ts';
import {
  readStaticSiteRecord,
  requireRelease,
  verifyStaticSiteTree,
} from './site-fleet-storage.ts';
import { createProjectBackup, projectBackupState } from './hosting-project-backup.ts';
import type { Exec } from './termux-admin.ts';

/** Capture only stopped/archived static releases and configuration, not activity logs. */
export function backupStaticProject(options: {
  root: string;
  firstPort: number;
  id: string;
  archived: boolean;
  approved: boolean;
  state?: string;
  run?: Exec;
}) {
  const { root, firstPort, id, archived } = options;
  const state = options.state ?? projectBackupState();
  if (!/^site-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid static backup identity');
  if (root === state || root.startsWith(state + path.sep) || state.startsWith(root + path.sep))
    throw new Error('Static backup storage must be independent');
  privateRoot(root);
  const adapter = new StaticProjectArchive(root, firstPort, () => []);
  const source = archived ? path.join(root, '.retired', id) : path.join(root, id);
  return createProjectBackup({
    id,
    state,
    approved: options.approved,
    ...(options.run ? { run: options.run } : {}),
    capture: (payload) => {
      const review = adapter.deletionReview(id, archived);
      if (!archived && !absent(path.join(root, '.retired', id)))
        throw new Error('Static archive identity collision');
      const record = readStaticSiteRecord(source, id, firstPort);
      const releases = readdirSync(path.join(source, 'releases')).sort();
      for (const release of releases) countStaticRelease(requireRelease(source, release));
      const target = path.join(payload, 'project');
      mkdirSync(target, { mode: 0o700 });
      copyFileSync(
        path.join(source, '.pockethost-site.json'),
        path.join(target, '.pockethost-site.json'),
      );
      cpSync(path.join(source, 'releases'), path.join(target, 'releases'), {
        recursive: true,
        force: false,
        errorOnExist: true,
        dereference: false,
      });
      verifyStaticSiteTree(target);
      readStaticSiteRecord(target, id, firstPort);
      if (adapter.deletionReview(id, archived).revision !== review.revision)
        throw new Error('Static project changed during backup capture');
      return {
        name: record.name,
        layout: archived ? 'archived' : 'active',
        releases,
        databaseConsistency: 'not-applicable',
      };
    },
  });
}

import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, unlinkSync } from 'node:fs';
import { createConnection } from 'node:net';
import path from 'node:path';
import type { Server } from 'node:http';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { writeAtomicReplacement } from './atomic-replacement.ts';

function identity(file: string) {
  const stat = lstatSync(file);
  if (!stat.isSocket() || stat.uid !== process.getuid?.())
    throw Error('named-origin-socket-foreign');
  return { dev: stat.dev, ino: stat.ino };
}

function refused(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    const client = createConnection(file);
    const finish = (value: boolean) => {
      client.destroy();
      resolve(value);
    };
    client.once('connect', () => finish(false));
    client.once('error', (error: NodeJS.ErrnoException) => finish(error.code === 'ECONNREFUSED'));
    client.setTimeout(1000, () => finish(false));
  });
}

/** Bind only inside the private application directory. On restart, remove
 * only the exact previously recorded socket inode with a refused connection. */
export async function listenNamedOrigin(server: Server, file: string): Promise<void> {
  const directory = path.dirname(file);
  checkedDirectory(directory);
  if ((lstatSync(directory).mode & 0o077) !== 0) throw Error('named-origin-directory-unverified');
  const marker = file + '.owner.json';
  if (!absent(file)) {
    const previous = JSON.parse(privateText(marker));
    const current = identity(file);
    if (previous.dev !== current.dev || previous.ino !== current.ino || !(await refused(file)))
      throw Error('named-origin-socket-busy-or-unverified');
    const again = identity(file);
    if (again.dev !== current.dev || again.ino !== current.ino)
      throw Error('named-origin-socket-changed');
    unlinkSync(file);
  }
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(file, () => {
      server.off('error', reject);
      resolve();
    });
  });
  try {
    chmodSync(file, 0o600);
    const current = identity(file);
    if (!absent(marker)) privateText(marker);
    writeAtomicReplacement(
      path.join(directory, '.named-origin-' + randomUUID()),
      marker,
      JSON.stringify(current) + '\n',
    );
  } catch (error) {
    server.close();
    throw error;
  }
}

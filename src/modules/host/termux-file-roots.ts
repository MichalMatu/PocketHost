import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  createReadStream,
  fstatSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { legacyAgentRoot, managedAgentRoot } from './managed-agent.ts';
import {
  BACKUP_EXPORT_FOLDER,
  BACKUP_EXPORT_NAME,
  MIGRATION_EXPORT_NAME,
} from './node-backup-export.ts';

export type FileRoot = 'home' | 'prefix' | 'shared';
export type FileMutation =
  'mkdir' | 'save' | 'copy' | 'copy-tree' | 'move' | 'delete' | 'delete-tree' | 'upload';
export class TermuxDeleteRefused extends Error {
  readonly reason: 'file-absent' | 'directory-not-empty';

  constructor(reason: 'file-absent' | 'directory-not-empty') {
    super(reason === 'file-absent' ? 'Path absent' : 'Directory is not empty');
    this.reason = reason;
  }
}

export interface FileEntry {
  name: string;
  kind: 'directory' | 'file' | 'link' | 'other';
  bytes: number;
}
const MAX_ENTRIES = 300;
const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_TRANSFER = 2 * 1024 * 1024;
const MAX_DEPTH = 32;
const OWN_ROOTS: Record<FileRoot, string> = {
  home: os.homedir(),
  prefix: '/data/data/com.termux/files/usr',
  shared: path.join(os.homedir(), 'storage', 'shared'),
};

/** One root is chosen explicitly; request paths are always root-relative. */
export class TermuxFileRoots {
  constructor(privateRoots: Record<FileRoot, string> = OWN_ROOTS) {
    this.roots = privateRoots;
  }
  private readonly roots: Record<FileRoot, string>;

  available(): Array<{ id: FileRoot; available: boolean }> {
    return (['home', 'prefix', 'shared'] as const).map((id) => {
      try {
        this.base(id);
        return { id, available: true };
      } catch {
        return { id, available: false };
      }
    });
  }
  private base(root: FileRoot): string {
    if (!Object.hasOwn(this.roots, root)) throw new RangeError('Unknown filesystem root');
    const candidate = this.roots[root];
    const actual = realpathSync(candidate);
    if (!statSync(actual).isDirectory()) throw new RangeError('Root unavailable');
    return actual;
  }
  private parts(relative: string): string[] {
    if (
      typeof relative !== 'string' ||
      relative.length > 1024 ||
      relative.startsWith('/') ||
      relative.includes('\\') ||
      relative.includes('\0')
    )
      throw new RangeError('Invalid relative path');
    if (relative === '') return [];
    const parts = relative.split('/');
    if (
      parts.length > MAX_DEPTH ||
      parts.some((part) => !part || part === '.' || part === '..' || part.length > 255)
    )
      throw new RangeError('Unsafe path segment');
    return parts;
  }
  private protectedPaths() {
    const home = this.base('home');
    const state = path.join(home, '.local/state/pockethost');
    let prefix = path.resolve(this.roots.prefix);
    try {
      prefix = this.base('prefix');
    } catch {
      // The prefix is not currently browsable; home/shared remain independent.
    }
    const agent = [managedAgentRoot(home), legacyAgentRoot(home)].map((at) => ({
      at,
      variants: false,
      reason: 'Protected Local Agent state',
    }));
    const directories = [
      path.join(state, 'panel-auth'),
      path.join(home, '.ssh'),
      path.join(prefix, 'etc/ssh'),
      path.join(prefix, 'var/service/pockethost-ssh'),
    ].map((at) => ({ at, variants: false, reason: 'Protected owner security state' }));
    const records = [
      'panel-auth-approval.json',
      'panel-owner.json',
      'lan-gateway.json',
      'node-access-mode',
      'node-owner-token',
    ].map((name) => ({
      at: path.join(state, name),
      variants: true,
      reason: 'Protected owner security state',
    }));
    return [...agent, ...directories, ...records];
  }
  private protectedPathReason(
    target: string,
    includeAncestors = false,
    rules = this.protectedPaths(),
  ): string | undefined {
    return rules.find(
      ({ at, variants }) =>
        target === at ||
        target.startsWith(at + path.sep) ||
        (variants && target.startsWith(at + '.')) ||
        (includeAncestors && at.startsWith(target + path.sep)),
    )?.reason;
  }
  private locate(root: FileRoot, relative: string, allowMissing = false, deleting = false): string {
    const parts = this.parts(relative);
    let current = this.base(root);
    const protectedReason = this.protectedPathReason(path.join(current, ...parts));
    if (protectedReason) throw new Error(protectedReason);
    for (let index = 0; index < parts.length; index++) {
      current = path.join(current, parts[index]!);
      let stat: ReturnType<typeof lstatSync> | null = null;
      try {
        stat = lstatSync(current);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
      if (stat) {
        if (stat.isSymbolicLink()) throw new Error('Linked path refused');
        if (index < parts.length - 1 && !stat.isDirectory())
          throw new Error('Parent is not a directory');
      } else if (!allowMissing || index < parts.length - 1) {
        if (deleting) throw new TermuxDeleteRefused('file-absent');
        throw new Error('Path absent');
      }
    }
    return current;
  }
  list(root: FileRoot, relative = ''): { path: string; entries: FileEntry[]; truncated: boolean } {
    const dir = this.locate(root, relative);
    if (!lstatSync(dir).isDirectory()) throw new Error('Not a directory');
    const rules = this.protectedPaths();
    const names = readdirSync(dir)
      .filter((name) => !this.protectedPathReason(path.join(dir, name), false, rules))
      .sort();
    const entries: FileEntry[] = [];
    for (const name of names.slice(0, MAX_ENTRIES)) {
      const target = path.join(dir, name);
      try {
        const stat = lstatSync(target);
        entries.push({
          name,
          kind: stat.isSymbolicLink()
            ? 'link'
            : stat.isDirectory()
              ? 'directory'
              : stat.isFile()
                ? 'file'
                : 'other',
          bytes: stat.isFile() ? stat.size : 0,
        });
      } catch {
        /* Removed or inaccessible during traversal; do not invent metadata. */
      }
    }
    return { path: relative, entries, truncated: names.length > MAX_ENTRIES };
  }
  readText(root: FileRoot, relative: string): { content: string; bytes: number } {
    if (!relative) throw new RangeError('File path required');
    const target = this.locate(root, relative);
    const stat = lstatSync(target);
    if (!stat.isFile() || stat.size > MAX_TEXT_BYTES) throw new Error('Text read limit exceeded');
    const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const contents = readFileSync(fd);
      if (contents.length > MAX_TEXT_BYTES || contents.includes(0))
        throw new Error('Not a bounded text file');
      return {
        content: new TextDecoder('utf-8', { fatal: true }).decode(contents),
        bytes: contents.length,
      };
    } finally {
      closeSync(fd);
    }
  }
  export(root: FileRoot, relative: string): { name: string; base64: string; bytes: number } {
    if (!relative) throw new RangeError('File path required');
    const target = this.locate(root, relative);
    const stat = lstatSync(target);
    if (!stat.isFile() || stat.size > MAX_TRANSFER) throw new Error('Transfer limit exceeded');
    const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const bytes = readFileSync(fd);
      if (bytes.length > MAX_TRANSFER) throw new Error('Transfer limit exceeded');
      return { name: path.basename(target), base64: bytes.toString('base64'), bytes: bytes.length };
    } finally {
      closeSync(fd);
    }
  }
  openBackupArchive(relative: string) {
    const parts = this.parts(relative);
    if (
      parts.length !== 2 ||
      parts[0] !== BACKUP_EXPORT_FOLDER ||
      (!BACKUP_EXPORT_NAME.test(parts[1]!) && !MIGRATION_EXPORT_NAME.test(parts[1]!))
    )
      throw new RangeError('Invalid backup archive path');
    const target = this.locate('home', relative);
    const folder = lstatSync(path.dirname(target));
    if ((folder.mode & 0o077) !== 0 || (process.getuid && folder.uid !== process.getuid()))
      throw new Error('Unverified backup export directory');
    const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      if (
        !stat.isFile() ||
        stat.size <= 0 ||
        stat.nlink !== 1 ||
        (stat.mode & 0o077) !== 0 ||
        (process.getuid && stat.uid !== process.getuid())
      )
        throw new Error('Unverified backup archive');
      return {
        name: parts[1]!,
        bytes: stat.size,
        stream: createReadStream(target, { fd, autoClose: true }),
      };
    } catch (error) {
      closeSync(fd);
      throw error;
    }
  }

  private inspectTree(source: string): void {
    const pending: Array<{ at: string; depth: number }> = [{ at: source, depth: 0 }];
    let files = 0;
    let bytes = 0;
    while (pending.length) {
      const current = pending.pop()!;
      if (current.depth > MAX_DEPTH || ++files > 10000)
        throw new Error('Directory operation limit exceeded');
      const stat = lstatSync(current.at);
      if (stat.isSymbolicLink()) throw new Error('Linked tree entry refused');
      if (stat.isDirectory()) {
        for (const name of readdirSync(current.at)) {
          pending.push({ at: path.join(current.at, name), depth: current.depth + 1 });
        }
      } else if (stat.isFile()) {
        bytes += stat.size;
        if (bytes > 256 * 1024 * 1024) throw new Error('Directory operation byte limit exceeded');
      } else throw new Error('Unsupported filesystem entry in directory');
    }
  }

  apply(
    root: FileRoot,
    operation: FileMutation,
    relative: string,
    payload: { destination?: string; content?: string; base64?: string } = {},
  ): { changed: true } {
    if (!relative) throw new RangeError('Root-level mutation denied');
    const deleting = operation === 'delete' || operation === 'delete-tree';
    const target = this.locate(
      root,
      relative,
      operation === 'mkdir' || operation === 'save' || operation === 'upload',
      deleting,
    );
    if (operation === 'move' || operation === 'copy-tree' || operation === 'delete-tree') {
      const protectedReason = this.protectedPathReason(target, true);
      if (protectedReason) throw new Error(protectedReason);
    }
    switch (operation) {
      case 'mkdir':
        mkdirSync(target, { mode: 0o700 });
        break;
      case 'save': {
        if (
          typeof payload.content !== 'string' ||
          Buffer.byteLength(payload.content) > MAX_TEXT_BYTES
        )
          throw new RangeError('Text file too large');
        if (existsSync(target) && !lstatSync(target).isFile())
          throw new Error('Not a regular file');
        const temp = path.join(path.dirname(target), '.' + randomUUID() + '.tmp');
        writeFileSync(temp, payload.content, { flag: 'wx', mode: 0o600 });
        try {
          renameSync(temp, target);
        } catch (err) {
          rmSync(temp, { force: true });
          throw err;
        }
        break;
      }
      case 'upload': {
        const value = payload.base64;
        if (
          typeof value !== 'string' ||
          value.length > Math.ceil(MAX_TRANSFER / 3) * 4 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
        )
          throw new RangeError('Invalid upload encoding');
        const data = Buffer.from(value, 'base64');
        if (data.length > MAX_TRANSFER || data.toString('base64') !== value)
          throw new RangeError('Upload size or encoding invalid');
        writeFileSync(target, data, { flag: 'wx', mode: 0o600 });
        break;
      }
      case 'copy':
      case 'copy-tree':
      case 'move': {
        if (!payload.destination) throw new RangeError('Destination required');
        const destination = this.locate(root, payload.destination, true);
        if (operation !== 'copy') {
          const protectedReason = this.protectedPathReason(destination, true);
          if (protectedReason) throw new Error(protectedReason);
        }
        if (existsSync(destination)) throw new Error('Destination already exists');
        if (operation === 'copy') {
          const st = lstatSync(target);
          if (!st.isFile() || st.size > MAX_TEXT_BYTES)
            throw new Error('Copy requires bounded file');
          copyFileSync(target, destination, constants.COPYFILE_EXCL);
        } else if (operation === 'copy-tree') {
          this.inspectTree(target);
          cpSync(target, destination, {
            recursive: true,
            force: false,
            errorOnExist: true,
            dereference: false,
          });
        } else renameSync(target, destination);
        break;
      }
      case 'delete':
        if (lstatSync(target).isDirectory()) {
          if (readdirSync(target).length) throw new TermuxDeleteRefused('directory-not-empty');
          rmdirSync(target);
        } else rmSync(target);
        break;
      case 'delete-tree':
        this.inspectTree(target);
        rmSync(target, { recursive: true, force: false });
        break;
      default:
        throw new RangeError('Unknown file operation');
    }
    return { changed: true };
  }
}

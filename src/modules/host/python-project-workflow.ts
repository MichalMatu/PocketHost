import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { inspectStoppedProjectDeletion, deleteStoppedProject } from './hosting-archive-deletion.ts';
import {
  inspectProvisionedPythonArchive,
  inspectStoppedProvisionedPython,
} from './python-archive-preflight.ts';
import { restoreProvisionedPythonArchive } from './python-archive-restore.ts';
import { backupPythonProject } from './python-project-backup.ts';
import { hasNamedPublication } from './named-publication-runtime.ts';
import { requireRetirementUnpublished } from './hosting-retirement-publication.ts';
import { githubAccount, type GitHubAccountHost } from './github-account.ts';
import { createMutationQueue, createSourceAcquisitionQueue } from './mutation-queue.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { PythonProjectRuntime } from './python-project-runtime.ts';
import { pythonLanPort } from './python-lan-ports.ts';
import type { QuickTunnelRegistryController } from './quick-tunnel-session.mjs';

type SourceSelection = {
  repository: string;
  commit: string;
  directory: string;
};

type StageSelection = SourceSelection & {
  expectedCandidate: string | null;
  runtime: unknown;
  http: unknown;
  data: unknown;
  frontend: Parameters<PythonProjectHost['stage']>[2]['frontend'];
  environment: Record<string, string>;
};

type Account = Pick<GitHubAccountHost, 'previewPythonSource' | 'readPythonSource'> &
  Partial<Pick<GitHubAccountHost, 'withPythonSourceArtifact'>>;

const RELEASE = /^r-[a-f0-9]{32}$/;

export class PythonPublicationBlocksRuntime extends Error {}

function releaseId(value: unknown): string {
  if (typeof value !== 'string' || !RELEASE.test(value))
    throw new RangeError('Expected reviewed Python release');
  return value;
}

/** Server-only project workflow. The HTTP adapter owns request authorization
 * and validation; this layer never returns source bytes or private settings.
 */
export class PythonProjectWorkflow {
  private readonly serial = createMutationQueue();
  private readonly acquireSource = createSourceAcquisitionQueue(this.serial);

  private readonly projects: PythonProjectHost;
  private readonly runtime: PythonProjectRuntime;
  private readonly container: string;
  private readonly account: Account;
  private readonly publications: QuickTunnelRegistryController | null;

  constructor(
    projects: PythonProjectHost,
    runtime: PythonProjectRuntime,
    container: string,
    account: Account = githubAccount,
    publications: QuickTunnelRegistryController | null = null,
  ) {
    this.projects = projects;
    this.runtime = runtime;
    this.container = container;
    this.account = account;
    this.publications = publications;
  }

  async list() {
    return Promise.all(this.projects.list().map((project) => this.runtime.status(project.id)));
  }

  catalogInventory() {
    return this.projects.catalogInventory();
  }

  status(id: string) {
    return this.runtime.status(id);
  }

  async publication(id?: string) {
    if (id !== undefined) this.projects.inspect(id);
    const enabled = this.publications !== null;
    if (id !== undefined)
      return {
        publication: this.publications
          ? await this.publications.status(id)
          : { siteId: id, state: 'stopped', url: null, reason: null },
        enabled,
      };
    return {
      publications: this.publications ? await this.publications.statuses() : [],
      limit: HOSTING_INSTALLED_LIMIT,
      enabled,
    };
  }

  archiveAccess() {
    const publications = this.publications;
    const { units, free, status, ...context } = this.runtime.archiveContext();
    const options = { ...context, container: context.pythonContainer, units, free, status };
    return {
      context,
      backup: (id: string, archived: boolean) =>
        backupPythonProject({ context: options, id, archived, approved: true }),
      provisioned: {
        inspect: (id: string) => inspectProvisionedPythonArchive(options, id),
        attestStopped: (id: string) => inspectStoppedProvisionedPython(options, id),
        inspectStopped: (id: string) => inspectStoppedProjectDeletion(options, id),
        deleteStopped: (id: string, approval: unknown) =>
          deleteStoppedProject(options, id, approval, (reviewed) => {
            const project = this.projects.inspect(id);
            if (
              project.name !== reviewed.name ||
              project.candidateRelease !== reviewed.candidateRelease
            )
              throw new Error('Python project changed before retirement');
            return this.runtime.archiveProvisioned(
              id,
              reviewed.name,
              project.createdAt,
              true,
              reviewed.candidateRelease,
              reviewed.activeRelease,
            );
          }),
        restore: (id: string, approval: unknown) =>
          restoreProvisionedPythonArchive(options, id, approval),
      },
      serialize: this.serial,
      readQuick: publications ? (id: string) => publications.status(id) : null,
    };
  }

  serializePublication<T>(job: () => Promise<T>): Promise<T> {
    return this.serial(job);
  }

  publicationAction(id: string, publish: boolean) {
    return this.serial(async () => {
      this.projects.inspect(id);
      if (!this.publications) throw new Error('Python publication disabled');
      if (publish && hasNamedPublication(id)) throw Error('Named publication is active');
      if (publish && (await this.runtime.applicationTarget(id))?.projectId !== id)
        throw new Error('Python runtime unverified');
      return {
        publication: await (publish ? this.publications.start(id) : this.publications.stop(id)),
        enabled: true,
      };
    });
  }

  private async requireUnpublished(id: string) {
    if (
      this.publications &&
      !['stopped', 'failed'].includes((await this.publications.status(id)).state)
    )
      throw new PythonPublicationBlocksRuntime(
        'Publication must be checked before changing runtime',
      );
  }

  traffic(id: string, url: string) {
    return this.runtime.traffic(id, url, pythonLanPort);
  }

  logs(id: string) {
    return this.runtime.logs(id);
  }

  async health(id: string) {
    const before = await this.runtime.status(id);
    const target = before.state === 'running' ? await this.runtime.applicationTarget(id) : null;
    const after = await this.runtime.status(id);
    const ready =
      target?.projectId === id &&
      target.port === before.port &&
      after.state === 'running' &&
      after.port === before.port &&
      after.activeRelease === before.activeRelease;
    return {
      projectId: id,
      release: after.activeRelease,
      port: after.port,
      ready,
      lanPort: ready ? pythonLanPort(after.port) : null,
    };
  }

  async releases(id: string) {
    const project = await this.runtime.status(id);
    return {
      project,
      releases: this.projects.releaseIds(id),
    };
  }

  release(id: string, release: string) {
    return this.projects.inspectRelease(id, releaseId(release), this.container);
  }

  snapshots(id: string) {
    return this.runtime.listSnapshots(id);
  }

  captureSnapshot(id: string, expectedRelease: string, approved: boolean) {
    return this.serial(() => this.runtime.snapshotData(id, releaseId(expectedRelease), approved));
  }

  verifySnapshot(id: string, snapshot: string) {
    return this.serial(async () => this.runtime.verifySnapshot(id, snapshot));
  }

  stageSnapshot(id: string, snapshot: string, approved: boolean) {
    return this.serial(() => this.runtime.stageSnapshot(id, snapshot, approved));
  }

  create(name: unknown) {
    return this.serial(async () => this.projects.create(name));
  }

  archive(
    id: string,
    expectedName: string,
    expectedCreatedAt: string,
    approved: boolean,
    expectedCandidate: string | null,
    expectedActiveRelease: string | null = null,
  ) {
    return this.serial(async () => {
      const publications = this.publications;
      await requireRetirementUnpublished(
        id,
        hasNamedPublication,
        publications ? (key) => publications.status(key) : null,
      );
      return expectedActiveRelease === null
        ? this.runtime.archiveUnprovisioned(
            id,
            expectedName,
            expectedCreatedAt,
            approved,
            expectedCandidate,
          )
        : this.runtime.archiveProvisioned(
            id,
            expectedName,
            expectedCreatedAt,
            approved,
            expectedCandidate,
            expectedActiveRelease,
          );
    });
  }

  preview(input: SourceSelection) {
    return this.account.previewPythonSource(input.repository, input.commit, input.directory);
  }

  stage(id: string, input: StageSelection) {
    return this.acquireSource(
      id,
      () => {
        const project = this.projects.inspect(id);
        if (project.candidateRelease !== input.expectedCandidate)
          throw new Error('Python candidate changed');
        return JSON.stringify(project);
      },
      async (commit) => {
        const consume = (
          imported:
            | Awaited<ReturnType<GitHubAccountHost['readPythonSource']>>
            | import('./python-github-source.ts').VerifiedPythonSourceArtifact,
        ) =>
          commit(() => {
            if (
              imported.repository !== input.repository ||
              imported.commit !== input.commit ||
              imported.directory !== input.directory
            )
              throw new Error('Python source selection changed');
            return this.projects.stage(id, input.expectedCandidate, {
              ...imported,
              runtime: input.runtime,
              http: input.http,
              data: input.data,
              frontend: input.frontend,
              environment: input.environment,
            });
          });
        if (this.account.withPythonSourceArtifact)
          return this.account.withPythonSourceArtifact(
            input.repository,
            input.commit,
            input.directory,
            consume,
          );
        return consume(
          await this.account.readPythonSource(input.repository, input.commit, input.directory),
        );
      },
    );
  }

  prepare(id: string, release: string, approved: boolean) {
    return this.serial(async () => {
      await this.projects.prepare(id, releaseId(release), this.container, approved);
      return this.runtime.status(id);
    });
  }

  provision(id: string, release: string, directories: readonly string[], approved: boolean) {
    return this.serial(async () => {
      await this.requireUnpublished(id);
      return this.runtime.provision(id, releaseId(release), directories, approved);
    });
  }

  select(id: string, release: string, compatibleData: boolean, initialize: boolean) {
    return this.serial(async () => {
      await this.requireUnpublished(id);
      return this.runtime.select(id, releaseId(release), compatibleData, initialize === true);
    });
  }

  selectStored(id: string, release: string, expected: string, compatibleData: boolean) {
    return this.serial(async () => {
      await this.requireUnpublished(id);
      return this.runtime.select(
        id,
        releaseId(release),
        compatibleData,
        false,
        releaseId(expected),
      );
    });
  }

  recoverySettings(id: string, change?: unknown) {
    return change === undefined
      ? this.runtime.recoverySettings(id)
      : this.serial(() => this.runtime.recoverySettings(id, change));
  }

  recoveryIds(): string[] {
    return this.projects.list().map((project) => project.id);
  }

  recover(id: string): Promise<boolean> {
    return this.serial(() => this.runtime.recover(id));
  }

  lifecycle(
    id: string,
    action: 'start' | 'stop' | 'restart' | 'rollback' | 'recover-start',
    expectedRelease: string,
    approved: boolean,
  ) {
    return this.serial(async () => {
      const current = await this.runtime.status(id);
      if (
        current.activeRelease !== releaseId(expectedRelease) ||
        (current.state === 'unknown' && action !== 'recover-start' && action !== 'stop') ||
        (action === 'recover-start' && current.state !== 'unknown')
      )
        throw new Error('Python runtime selection changed or is unverified');
      if (approved !== true) throw new RangeError('Expected reviewed Python operation');
      await this.requireUnpublished(id);
      switch (action) {
        case 'recover-start':
          return this.runtime.recoverAndStart(id, expectedRelease, true);
        case 'start':
          return this.runtime.start(id, true);
        case 'stop':
          return this.runtime.stop(id, true);
        case 'restart':
          return this.runtime.restart(id, true);
        case 'rollback':
          return this.runtime.rollback(id, true);
        default:
          throw new RangeError('Unsupported Python operation');
      }
    });
  }
}

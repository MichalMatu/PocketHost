import type { SiteBundleFile } from '../sites/site-bundle.ts';
import type { SiteFleetHost } from './site-fleet-host.ts';

export type GithubStaticReader = (
  repository: string,
  commit: string,
  directory: string,
  digest: string,
) => Promise<SiteBundleFile[]>;

export function githubStaticInstallInput(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid reviewed GitHub source');
  const data = input as Record<string, unknown>;
  const { name, repository, commit, directory, digest, start } = data;
  if (
    Object.keys(data).length !== 6 ||
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 60 ||
    typeof repository !== 'string' ||
    repository.length > 140 ||
    typeof commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    typeof directory !== 'string' ||
    directory.length > 256 ||
    typeof digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(digest) ||
    typeof start !== 'boolean'
  )
    throw new RangeError('Invalid reviewed GitHub source');
  return { name: name.trim(), repository, commit, directory, digest, start };
}

/** Run only inside the existing site mutation serializer, after input validation. */
export async function installInitialStaticRelease(
  fleet: Pick<SiteFleetHost, 'create' | 'deploy' | 'start'>,
  siteName: string,
  files: SiteBundleFile[],
  start: boolean,
) {
  const created = await fleet.create(siteName);
  const imported = await fleet.deploy(created.id, files);
  if (!start || !imported.activeRelease) return imported;
  try {
    return await fleet.start(created.id, imported.activeRelease);
  } catch {
    // Preserve the verified imported release and let the existing readback
    // distinguish a failed start. Never invite the user to create it twice.
    return imported;
  }
}

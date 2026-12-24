import { assetName } from '../../shared/static-site-assets.ts';
import { validateSiteBundle } from '../../shared/static-site-bundle-validation.ts';
import type { FleetFile } from './site-fleet-contract.ts';

const maxConfigBytes = 32 * 1024;
type Template = { source: string; target: string; content: string };

export function configurationTemplates(files: ReadonlyArray<FleetFile>): Template[] {
  const names = new Set(files.map((item) => item.name.toLowerCase()));
  if (files.length >= 100) return [];
  const total = files.reduce((sum, item) => sum + item.bytes.length, 0);
  const proposed: Template[] = [];
  for (const file of files) {
    // These are already-supported static text-template extensions. No guesses
    // about environment variables, secrets, executable files, or required config.
    if (!/\.(?:ya?ml\.dist|css\.sample)$/i.test(file.name)) continue;
    const target = assetName(file.name.replace(/\.(?:dist|sample)$/i, ''));
    if (
      names.has(target.toLowerCase()) ||
      file.bytes.length === 0 ||
      file.bytes.length > maxConfigBytes ||
      total + file.bytes.length > 8 * 1024 * 1024
    )
      continue;
    if ([...names].some((name) => name.startsWith(target.toLowerCase() + '/'))) continue;
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
      if (content.includes('\0') || !content.trim()) continue;
      proposed.push({ source: file.name, target, content });
    } catch {
      /* Non-text templates are not offered. */
    }
    if (proposed.length >= 8) break;
  }
  return proposed.filter(
    (item) =>
      proposed.filter((other) => other.target.toLowerCase() === item.target.toLowerCase())
        .length === 1,
  );
}

export function configurationTemplateInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RangeError('Invalid configuration request');
  const { configurationTemplate, expectedRelease, expectedState, content, ...extra } =
    value as Record<string, unknown>;
  if (
    Object.keys(extra).length ||
    typeof configurationTemplate !== 'string' ||
    !/\.(?:ya?ml\.dist|css\.sample)$/i.test(configurationTemplate) ||
    typeof expectedRelease !== 'string' ||
    !/^r-[a-f0-9]{32}$/.test(expectedRelease) ||
    (expectedState !== 'running' && expectedState !== 'stopped') ||
    typeof content !== 'string' ||
    !content.trim() ||
    content.includes('\0') ||
    Buffer.byteLength(content) > maxConfigBytes
  )
    throw new RangeError('Invalid configuration request');
  return {
    configurationTemplate: assetName(configurationTemplate),
    expectedRelease,
    expectedState: expectedState as 'running' | 'stopped',
    content,
  };
}

export function applyConfigurationTemplate(
  files: ReadonlyArray<FleetFile>,
  input: ReturnType<typeof configurationTemplateInput>,
): FleetFile[] {
  const template = configurationTemplates(files).find(
    (item) => item.source === input.configurationTemplate,
  );
  if (!template) throw new RangeError('Configuration template missing or target already exists');
  // An immutable new release; leave the template and all other bytes unchanged.
  return validateSiteBundle([
    ...files,
    { name: template.target, bytes: Buffer.from(input.content, 'utf8') },
  ]);
}

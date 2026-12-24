// Conservative wheel-index input: pip still validates version and marker semantics.
const NAME = '[A-Za-z0-9][A-Za-z0-9._-]*';
const EXTRAS = '\\[\\s*' + NAME + '(?:\\s*,\\s*' + NAME + ')*\\s*\\]';
const VERSION = '(?:===|==|!=|~=|<=|>=|<|>)\\s*[A-Za-z0-9][A-Za-z0-9.*+!_-]*';
const SPEC = VERSION + '(?:\\s*,\\s*' + VERSION + ')*';
const PACKAGE = new RegExp(
  '^' + NAME + '(?:\\s*' + EXTRAS + ')?(?:\\s*(?:' + SPEC + '|\\(\\s*' + SPEC + '\\s*\\)))?$',
);
const MARKER = /^[A-Za-z0-9_."' \t<>=!~()+,-]+$/;

export const PYTHON_WHEEL_INDEX = 'https://pypi.org/simple';

/** Only plain reviewed package requirements are admitted. No nested files,
 * alternate sources, direct URLs, environment substitution or pip options.
 * Transitive metadata and guest pip configuration are separate trust limits.
 */
export function assertReviewedPythonRequirements(bytes: Buffer): void {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('Unsupported reviewed Python requirements encoding');
  }
  if (
    [...text].some((char) => {
      const value = char.codePointAt(0)!;
      return (
        (value < 32 && ![9, 10, 13].includes(value)) ||
        (value >= 127 && value <= 159) ||
        value === 0x2028 ||
        value === 0x2029
      );
    })
  )
    throw new Error('Unsupported reviewed Python requirements control character');
  if (/\r(?!\n)|\\[ \t]*(?:\r?\n|$)/.test(text))
    throw new Error('Unsupported reviewed Python requirements line boundary');
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const value = line.replace(/\s+#.*$/, '').trim();
    const [requirement = '', marker, ...extra] = value.split(';');
    if (
      /[\\$@]/.test(value) ||
      /(?:^|\s)-/.test(value) ||
      !PACKAGE.test(requirement.trim()) ||
      extra.length > 0 ||
      (marker !== undefined && (!marker.trim() || !MARKER.test(marker)))
    )
      throw new Error('Unsupported reviewed Python requirements syntax at line ' + (index + 1));
  }
}

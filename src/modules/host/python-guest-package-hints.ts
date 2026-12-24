/** Editable Debian 12 ARM64 hints for explicitly qualified wheel versions.
 * Evidence: docs/PYTHON_HOSTING_PLAN.md (PY-01 real-source/runtime feasibility).
 * This is not a dependency resolver; unknown wheels and conditional pins
 * remain manual. Never install anything during source preview.
 */
export function suggestPythonGuestPackages(requirements: string): string[] {
  const relevant = requirements
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/\s+#.*$/, '')
        .trim()
        .toLowerCase(),
    )
    .filter((line) => /^opencv[-_.]/.test(line));
  if (relevant.length !== 1) return [];
  if (!/^opencv-python\s*==\s*5\.0\.0\.93$/.test(relevant[0]!)) return [];
  return ['libxcb1', 'libgl1', 'libglib2.0-0'];
}

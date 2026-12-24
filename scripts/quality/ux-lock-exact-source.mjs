import { createHash } from 'node:crypto';

// RA-CAP: recorded under the standing 14 Dec exact-exception scope.
// Only the verified Node browser byte-policy delta; leave all source scans active.
export const approvedNodeSourceIntake = 'apps/admin/src/lib/node-source-import.ts';
const nodeIntakeBefore = '635cf7ac1ce134c2e1cffdd249ad65a0efac021da7f0eb44e25ea497cf833102';
const nodeIntakeAfter = '715e0a636cc9e4b634a19ce1f986957338ac58cb01d3252a6554045ca12d7661';
// PR2-D1: owner-selected universal import; existing 1100 KiB host envelope, no UI/layout changes.
// Preserve the prior accepted RA-CAP source and admit only this exact reviewed Node intake source.
const nodeIntakeD1After = '835632eb98dc19baf2d0ac9cdd35a4586fd27fa80a6f5db46bcac7695dd0cccb';
// PR2-D1 local raw folder/ZIP: reviewed addition; original editor admission unchanged.
const nodeIntakeLocalArtifactAfter =
  '29790c438564648632dc1a35610e4ad4e3c2f3497180685cab44b442fd753577';
// PR2-D2: reviewed direct root in bounded raw folder/ZIP; legacy editor remains canonical.
const nodeIntakeDirectArtifactAfter =
  'b2ba7d65e0977e924e840883315d130afb6b036f5434d718d368631a2897d206';
const nodeIntakeSourceSha256 = (source) => createHash('sha256').update(source).digest('hex');

export function exactSourceError(file, status, readBefore, readAfter) {
  if (
    file === approvedNodeSourceIntake &&
    status === 'M' &&
    (nodeIntakeSourceSha256(readBefore(file)) !== nodeIntakeBefore ||
      ![
        nodeIntakeAfter,
        nodeIntakeD1After,
        nodeIntakeLocalArtifactAfter,
        nodeIntakeDirectArtifactAfter,
      ].includes(nodeIntakeSourceSha256(readAfter(file))))
  ) {
    return file + ': unrelated change outside the exact Node intake byte policy';
  }
  if (file === 'apps/admin/src/components/hosting-project-row.tsx') {
    const digest = (source) => createHash('sha256').update(source).digest('hex');
    if (
      digest(readBefore(file)) !==
        '25850f82a6a4336d830b3a21f112e22f393bb7bd417802678e9d458b47b29491' ||
      digest(readAfter(file)) !== '23159b3cb9ad3b2eae62bedc8e3a98884288402c90582dcbc1fed9257d5eeb3b'
    )
      return file + ': unrelated change outside the approved catalog row layout';
  }
  return null;
}

// Owner-authorized RA-CAP: exact data-contract import and catalog bound only.
// All other accepted foundation bytes, permissions and UI presentation stay unchanged.
const capacityEdits = new Map([
  [
    'apps/admin/src/lib/node-hosting-client.ts',
    ['value.projects.length > 8', 'value.projects.length > HOSTING_INSTALLED_LIMIT'],
  ],
  [
    'apps/admin/src/lib/site-fleet-schema.ts',
    ['z.array(fleetSiteSchema).max(8)', 'z.array(fleetSiteSchema).max(HOSTING_INSTALLED_LIMIT)'],
  ],
]);
export const capacityContractPaths = new Set(capacityEdits.keys());
export function approvedCapacityContract(file, before) {
  const edit = capacityEdits.get(file);
  const statement =
    'import { HOSTING_INSTALLED_LIMIT } from "../../../../src/shared/hosting-capacity.ts"\n';
  if (
    !edit ||
    typeof before !== 'string' ||
    before.includes(statement) ||
    before.split(edit[0]).length !== 2
  )
    return null;
  return statement + before.replace(edit[0], edit[1]);
}

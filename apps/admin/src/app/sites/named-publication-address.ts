export type PublicationZone = { id: string; name: string }

const subdomainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

export function validPublicationSubdomain(subdomain: string, required = false) {
  return subdomain === "" ? !required : subdomainLabel.test(subdomain)
}

export function previewPublicationAddress(zone: PublicationZone | undefined, subdomain: string, required = false) {
  if (!zone || !validPublicationSubdomain(subdomain, required)) return null
  return "https://" + (subdomain ? subdomain.toLowerCase() + "." : "") + zone.name
}

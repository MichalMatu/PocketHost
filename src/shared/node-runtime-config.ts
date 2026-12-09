/** Non-secret settings are part of an immutable, reviewed release manifest. */
export function parseNodeRuntimeConfig(manifest: unknown): {
  environment: Record<string, string>;
  persistentData: boolean;
} {
  function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new RangeError('Invalid PocketHost runtime configuration');
    return value as Record<string, unknown>;
  }
  const input = object(manifest).pockethostRuntime;
  if (input === undefined) return { environment: {}, persistentData: false };
  const config = object(input);
  if (
    Object.keys(config).some((key) => !['environment', 'persistentData'].includes(key)) ||
    (config.persistentData !== undefined && typeof config.persistentData !== 'boolean')
  )
    throw new RangeError('Invalid PocketHost runtime configuration');
  const entries = Object.entries(
    config.environment === undefined ? {} : object(config.environment),
  );
  if (entries.length > 16) throw new RangeError('Too many application environment variables');
  const environment: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (
      !/^APP_[A-Z][A-Z0-9_]{0,59}$/.test(name) ||
      /(?:PASSWORD|PASSWD|SECRET|TOKEN|CREDENTIAL|API_KEY|PRIVATE_KEY)/.test(name) ||
      typeof value !== 'string' ||
      value.length > 256 ||
      [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    )
      throw new RangeError('Only bounded non-secret APP_ environment settings are supported');
    environment[name] = value;
  }
  return { environment, persistentData: config.persistentData === true };
}

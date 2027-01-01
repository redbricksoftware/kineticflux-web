import type { TFunction } from 'i18next';

/**
 * Returns the empty-selection label for optional CONNECTOR_INSTANCE inputs.
 * Only generic_http steps talk to a public address when left unconnected;
 * any other optional vendor uses the plain "No connection" label.
 */
export function noConnectionLabelFor(
  vendor: string,
  t: TFunction,
  keyPrefix = '',
): string {
  const key = vendor === 'generic_http'
    ? 'auth.instances.noConnectionPublic'
    : 'auth.instances.noConnection';
  return t(`${keyPrefix}${key}`);
}

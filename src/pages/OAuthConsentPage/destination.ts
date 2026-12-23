/**
 * Where svc says the access goes: a host for http(s), otherwise a scheme, with a host if the address has one.
 *
 * - `web`: a host on the internet.
 * - `app`: an app on this computer.
 * - `scheme`: whichever program opens such links. A host in it says nothing about who gets the access, so
 *   `myapp://claude.ai` must not pass for Claude.
 * - `refused`: a scheme of the browser, of the network or of the operating system. No app has its own sign-in
 *   on one, and the address may well lead to a server.
 */
export type Destination = 'web' | 'app' | 'scheme' | 'refused';

/** The whole host is compared: `localhost.evil.example` is a host on the internet. */
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;

/** The same list as in svc, src/oauth/redirectAddress.ts: what svc refuses at /register is refused here too. */
const NOT_AN_APP = new RegExp(
  `^(${[
    'https?|wss?|ftps?|sftp|tftp|gopher|nntp|news|telnet|ssh|ldaps?|smb|cifs|nfs|afp|webdavs?|davs?|rtsp|rtmp|mms|ircs?|git|svn|magnet|ipfs|ipns',
    'blob|data|javascript|vbscript|file|filesystem|about|view-source|content|resource|jar|cid|mid|urn',
    'chrome(-.+)?|devtools|edge|brave|opera(-.+)?|moz-extension|safari-.+|microsoft-edge(-.+)?',
    'x-safari-.+|googlechromes?(-.+)?|firefox.*|touch-.+|onionhttps?|onionbrowsers?|yandexbrowser-open-url|ddgquicklink|vivaldi', // opens the address behind it in that browser
    'intent|android-app|market|itms(-.+)?|x-apple.+|ms-.+|search|search-ms|shell|res|hcp|mk|shortcuts|workflow',
    'mailto|tel|sms|smsto|sips?|facetime(-.+)?|callto|geo|webcals?|feed|xmpp',
    'web\\+.+|ext\\+.+', // handled by a website or an extension
  ].join('|')}):`,
  'i',
);

export function destinationOf(redirectHost: string): Destination {
  if (LOOPBACK.test(redirectHost)) return 'app';
  const scheme = /^[a-z][a-z\d+.-]*:(\/\/.*)?$/i.exec(redirectHost);
  if (!scheme) return 'web';
  if (NOT_AN_APP.test(redirectHost)) return 'refused';
  return scheme[1] === undefined ? 'app' : 'scheme';
}

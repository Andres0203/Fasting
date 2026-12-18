import { createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import type { PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { shellPaths } from '../shell-paths'

declare const self: { __WB_MANIFEST: Array<string | PrecacheEntry> }

precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  allowlist: shellPaths.map(
    (path) => new RegExp('^' + path + (path === '/' ? '' : '/?') + '(?:\\?|$)'),
  ),
}))

// Let the browser wait for every client of the outgoing worker. Do not claim
// uncontrolled documents or accept messages that would bypass this barrier.

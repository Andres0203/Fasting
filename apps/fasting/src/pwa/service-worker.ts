export type UpdateStatus = 'idle' | 'waiting' | 'ready' | 'error'

export function observeServiceWorker(
  container: ServiceWorkerContainer,
  publish: (status: UpdateStatus) => void,
  timeoutMs = 20_000,
) {
  let registration: ServiceWorkerRegistration | undefined
  let tracked: ServiceWorker | null = null
  let controller = container.controller
  let replaced = false
  let disposed = false
  let checking = false
  let checkTimer: ReturnType<typeof setTimeout> | undefined
  let installTimer: ReturnType<typeof setTimeout> | undefined
  let operation = 0
  let status: UpdateStatus = 'idle'

  function report(next: UpdateStatus) {
    if (status === next) return
    status = next
    publish(next)
  }

  function onStateChange() {
    if (!tracked) return
    if (!['installing', 'installed'].includes(tracked.state) || registration?.waiting === tracked) {
      clearTimeout(installTimer)
    }
    if (tracked.state === 'redundant' && !replaced) report('error')
    else refresh()
  }

  function refresh() {
    if (disposed) return
    const worker = registration?.installing ?? registration?.waiting ?? null
    if (tracked !== worker) {
      tracked?.removeEventListener('statechange', onStateChange)
      clearTimeout(installTimer)
      tracked = worker
      tracked?.addEventListener('statechange', onStateChange)
      if (worker?.state === 'installing') {
        installTimer = setTimeout(() => report('error'), timeoutMs)
      }
    }
    if (replaced) report('ready')
    // A first install passes through waiting too; it is an update only if a version is already active.
    else if (registration?.active && registration.waiting?.state === 'installed') report('waiting')
    else if (status === 'waiting') report('idle')
  }

  function controllerChanged() {
    const current = container.controller
    if (controller && current && controller !== current) replaced = true
    controller = current
    refresh()
  }

  async function check() {
    if (disposed || checking) return
    if (registration?.waiting || replaced) {
      refresh()
      return
    }

    checking = true
    report('idle')
    const attempt = ++operation
    checkTimer = setTimeout(() => {
      operation++
      checking = false
      report('error')
    }, timeoutMs)
    try {
      if (registration) {
        await registration.update()
      } else {
        const result = await container.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
        if (disposed || attempt !== operation) return
        registration = result
        registration.addEventListener('updatefound', refresh)
      }
      if (attempt === operation) {
        refresh()
        if (tracked?.state === 'installing') {
          clearTimeout(installTimer)
          installTimer = setTimeout(() => report('error'), timeoutMs)
        }
      }
    } catch {
      if (!disposed && attempt === operation) report('error')
    } finally {
      if (attempt === operation) {
        clearTimeout(checkTimer)
        checking = false
      }
    }
  }

  container.addEventListener('controllerchange', controllerChanged)
  void check()

  return {
    check,
    refresh: controllerChanged,
    dispose() {
      disposed = true
      operation++
      clearTimeout(checkTimer)
      clearTimeout(installTimer)
      tracked?.removeEventListener('statechange', onStateChange)
      registration?.removeEventListener('updatefound', refresh)
      container.removeEventListener('controllerchange', controllerChanged)
    },
  }
}

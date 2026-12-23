import { afterEach, describe, expect, it, vi } from 'vitest'
import { observeServiceWorker } from '../apps/fasting/src/pwa/service-worker'
import { resolvePendingChanges, type PendingChanges } from '../apps/fasting/src/changes/pending-changes'

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing'
  postMessage = vi.fn()

  move(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

function fixture() {
  const registration = Object.assign(new EventTarget(), {
    installing: null as FakeWorker | null,
    waiting: null as FakeWorker | null,
    active: new FakeWorker() as FakeWorker | null,
    update: vi.fn(async () => {}),
  })
  const container = Object.assign(new EventTarget(), {
    controller: new FakeWorker() as FakeWorker | null,
    register: vi.fn(async () => registration),
  })
  const publish = vi.fn()
  const watch = () => observeServiceWorker(container as unknown as ServiceWorkerContainer, publish, 50)
  return { registration, container, publish, watch }
}

afterEach(() => vi.useRealTimers())

describe('ciclo del service worker', () => {
  it('detecta la espera sin enviar señales de activación y limpia listeners', async () => {
    const { container, registration, publish, watch } = fixture()
    const monitor = watch()
    await Promise.resolve()
    const worker = new FakeWorker()
    registration.installing = worker
    registration.dispatchEvent(new Event('updatefound'))
    registration.installing = null
    registration.waiting = worker
    worker.move('installed')
    expect(publish).toHaveBeenLastCalledWith('waiting')
    expect(worker.postMessage).not.toHaveBeenCalled()

    monitor.dispose()
    publish.mockClear()
    worker.move('redundant')
    container.dispatchEvent(new Event('controllerchange'))
    registration.dispatchEvent(new Event('updatefound'))
    expect(publish).not.toHaveBeenCalled()
  })

  it('no anuncia como actualización la espera de la primera instalación', async () => {
    const { registration, publish, watch } = fixture()
    registration.active = null
    const monitor = watch()
    await Promise.resolve()
    const worker = new FakeWorker()
    registration.installing = worker
    registration.dispatchEvent(new Event('updatefound'))
    registration.installing = null
    registration.waiting = worker
    worker.move('installed')
    expect(publish).not.toHaveBeenCalledWith('waiting')
    monitor.dispose()
  })

  it('detecta worker redundante y se recupera al reintentar', async () => {
    const { registration, publish, watch } = fixture()
    const monitor = watch()
    await Promise.resolve()
    const worker = new FakeWorker()
    registration.installing = worker
    registration.dispatchEvent(new Event('updatefound'))
    registration.installing = null
    worker.move('redundant')
    expect(publish).toHaveBeenLastCalledWith('error')
    const next = new FakeWorker()
    next.state = 'installed'
    registration.waiting = next
    await monitor.check()
    expect(publish).toHaveBeenLastCalledWith('waiting')
    monitor.dispose()
  })

  it('acota un registro bloqueado, ignora su retorno tardío y permite reintentar', async () => {
    vi.useFakeTimers()
    const { container, registration, publish, watch } = fixture()
    let finish!: () => void
    container.register.mockImplementationOnce(() => new Promise((resolve) => {
      finish = () => resolve(registration)
    }))
    const monitor = watch()
    await vi.advanceTimersByTimeAsync(51)
    expect(publish).toHaveBeenLastCalledWith('error')
    await monitor.check()
    finish()
    await Promise.resolve()
    expect(container.register).toHaveBeenCalledTimes(2)
    expect(publish).toHaveBeenLastCalledWith('idle')
    monitor.dispose()
  })

  it('acota una instalación estancada y reconoce el worker si termina tarde', async () => {
    vi.useFakeTimers()
    const { registration, publish, watch } = fixture()
    const worker = new FakeWorker()
    registration.installing = worker
    const monitor = watch()
    await vi.advanceTimersByTimeAsync(51)
    expect(publish).toHaveBeenLastCalledWith('error')
    registration.installing = null
    registration.waiting = worker
    worker.move('installed')
    expect(publish).toHaveBeenLastCalledWith('waiting')
    monitor.dispose()
  })

  it('la primera activación no se anuncia como reemplazo', async () => {
    const { container, registration, publish, watch } = fixture()
    container.controller = null
    const monitor = watch()
    await Promise.resolve()
    const worker = new FakeWorker()
    registration.installing = worker
    registration.dispatchEvent(new Event('updatefound'))
    registration.installing = null
    worker.move('activated')
    container.controller = worker
    container.dispatchEvent(new Event('controllerchange'))
    expect(publish).not.toHaveBeenCalled()
    monitor.dispose()
  })

  it('recupera el estado si se perdió el evento de cambio de controlador', async () => {
    const { container, publish, watch } = fixture()
    const monitor = watch()
    await Promise.resolve()
    container.controller = new FakeWorker()
    monitor.refresh()
    expect(publish).toHaveBeenLastCalledWith('ready')
    monitor.dispose()
  })

  it('informa del error de registro y permite recuperarse', async () => {
    const { container, publish, watch } = fixture()
    container.register.mockRejectedValueOnce(new Error('offline'))
    const monitor = watch()
    await Promise.resolve()
    expect(publish).toHaveBeenLastCalledWith('error')
    await monitor.check()
    expect(publish).toHaveBeenLastCalledWith('idle')
    monitor.dispose()
  })
})

describe('protección de cambios', () => {
  it('guardar y descartar permiten continuar solo cuando se resolvieron los cambios', async () => {
    let dirty = true
    const changes: PendingChanges = {
      hasChanges: () => dirty,
      async save() { dirty = false },
      discard() { dirty = false },
    }
    await expect(resolvePendingChanges(changes, 'stay')).resolves.toBe(false)
    expect(dirty).toBe(true)
    await expect(resolvePendingChanges(changes, 'save')).resolves.toBe(true)
    dirty = true
    await expect(resolvePendingChanges(changes, 'discard')).resolves.toBe(true)
  })

  it('preserva cambios ante error de guardado o edición durante el guardado', async () => {
    const changes = { hasChanges: () => true, save: vi.fn(async () => {}), discard: vi.fn() }
    changes.save.mockRejectedValueOnce(new Error('fallo de prueba'))
    await expect(resolvePendingChanges(changes, 'save')).rejects.toThrow('fallo de prueba')
    await expect(resolvePendingChanges(changes, 'save')).resolves.toBe(false)
    expect(changes.discard).not.toHaveBeenCalled()
  })
})

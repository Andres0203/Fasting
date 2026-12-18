import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { destinations } from '../apps/fasting/src/routes'
import {
  EmptyState, FloatingNavigation, GlassCard, PrimaryButton, SecondaryButton, StatusIndicator,
} from '../packages/shared-ui/components'

afterEach(cleanup)

describe('componentes compartidos', () => {
  it('identifica un único destino actual entre cinco enlaces reales', () => {
    render(<FloatingNavigation items={destinations} currentPath="/perfil" />)
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }))
    expect(nav.getAllByRole('link')).toHaveLength(5)
    expect(nav.getByRole('link', { current: 'page' }).getAttribute('href')).toBe('/perfil')
  })

  it('bloquea una acción en carga y mantiene su nombre accesible', () => {
    const onClick = vi.fn()
    const { rerender } = render(<PrimaryButton loading onClick={onClick}>Actualizar</PrimaryButton>)
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Actualizar' })
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()

    rerender(<PrimaryButton onClick={onClick}>Actualizar</PrimaryButton>)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('presenta un estado textual y permite ofrecer una acción alternativa', () => {
    render(
      <GlassCard aria-label="Disponibilidad">
        <StatusIndicator state="offline" />
        <EmptyState title="Sin resultados" action={<SecondaryButton>Reintentar</SecondaryButton>}>
          Revisa la conexión.
        </EmptyState>
      </GlassCard>,
    )
    const region = within(screen.getByRole('region', { name: 'Disponibilidad' }))
    expect(region.getByText('Sin conexión')).toBeTruthy()
    expect(region.getByRole('heading', { name: 'Sin resultados' })).toBeTruthy()
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Reintentar' }).type).toBe('button')
  })
})

import {
  CircleAlert, CircleCheck, Clock, HelpCircle, Info, LoaderCircle,
  Lock, WifiOff, type LucideIcon,
} from 'lucide-react'
import type { ComponentPropsWithoutRef, MouseEventHandler, ReactNode } from 'react'

type CardProps = ComponentPropsWithoutRef<'section'>

export function GlassCard({ className = '', ...props }: CardProps) {
  return <section className={`glass card ${className}`} {...props} />
}

type ButtonProps = ComponentPropsWithoutRef<'button'> & { loading?: boolean }

function Button({
  variant, type = 'button', loading = false, disabled, children, className = '', ...props
}: ButtonProps & { variant: 'primary' | 'secondary' }) {
  return (
    <button
      {...props}
      type={type}
      className={`button button-${variant} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && <LoaderCircle className="spinner" size={18} aria-hidden="true" />}
      {children}
    </button>
  )
}

export function PrimaryButton(props: ButtonProps) {
  return <Button variant="primary" {...props} />
}

export function SecondaryButton(props: ButtonProps) {
  return <Button variant="secondary" {...props} />
}

const statuses = {
  pending: { icon: Clock, label: 'Pendiente' },
  confirmed: { icon: CircleCheck, label: 'Confirmado' },
  estimated: { icon: Info, label: 'Estimado' },
  unavailable: { icon: HelpCircle, label: 'No disponible' },
  error: { icon: CircleAlert, label: 'Error' },
  conflict: { icon: CircleAlert, label: 'Conflicto' },
  offline: { icon: WifiOff, label: 'Sin conexión' },
  restricted: { icon: Lock, label: 'Sin permisos' },
}

export function StatusIndicator({ state }: { state: keyof typeof statuses }) {
  const { icon: Icon, label } = statuses[state]
  return <span className="status"><Icon size={16} aria-hidden="true" />{label}</span>
}

export function EmptyState({ title, children, action }: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="space-y-2">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}

export function FloatingNavigation({ items, currentPath, onNavigate }: {
  items: readonly { href: string; label: string; icon: LucideIcon }[]
  currentPath: string
  onNavigate?: MouseEventHandler<HTMLAnchorElement>
}) {
  return (
    <nav aria-label="Principal" className="glass island">
      <ul>
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <a href={href} onClick={onNavigate} aria-current={href === currentPath ? 'page' : undefined}>
              <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

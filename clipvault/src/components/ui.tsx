import { Check, Copy, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { copyText } from '../lib/browser'

const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:bg-accent-strong',
  solid: 'bg-ink text-bg hover:opacity-90',
  outline: 'border border-edge text-ink hover:bg-sunk',
  ghost: 'text-ink hover:bg-sunk',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS
  icon?: LucideIcon
}

export function Button({ variant = 'outline', icon: Icon, className = '', children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[0.9375rem] font-semibold transition-[background-color,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={18} aria-hidden className="shrink-0" />}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 hover:bg-sunk ${className}`}
      {...props}
    >
      <Icon size={20} aria-hidden />
    </button>
  )
}

/** Shows for a moment that the text was copied, or that the browser refused. */
export function CopyButton({ text, label, children, variant = 'ghost', className = '' }: { text: string; label: string; children?: ReactNode; variant?: ButtonProps['variant']; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 1800)
    return () => clearTimeout(timer)
  }, [state])
  return (
    <Button
      variant={variant}
      icon={state === 'copied' ? Check : Copy}
      className={className}
      aria-label={children ? undefined : label}
      disabled={!text.trim()}
      onClick={async () => setState((await copyText(text)) ? 'copied' : 'failed')}
    >
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : (children ?? 'Copy')}</span>
    </Button>
  )
}

export function Notice({ children, onDismiss, action }: { children: ReactNode; onDismiss?: () => void; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-line bg-sunk p-4 text-[0.9375rem] leading-6">
      <TriangleAlert size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1 break-words">
        {children}
        {action && <div className="mt-3">{action}</div>}
      </div>
      {onDismiss && <IconButton icon={X} label="Dismiss" className="-m-2.5" onClick={onDismiss} />}
    </div>
  )
}

const SHAPES = {
  /** Centred on a computer, a sheet from the bottom on a phone. */
  sheet: 'm-0 mt-auto w-full rounded-t-2xl sm:m-auto sm:max-w-md sm:rounded-2xl max-h-[88dvh]',
  /** Side panel on a computer, the whole screen on a phone. */
  panel: 'from-right m-0 ml-auto h-dvh w-full lg:w-[30rem]',
}

/** Native <dialog>, which keeps focus inside, closes on Escape and hides the page from screen readers. */
export function Dialog({ label, shape = 'sheet', onClose, children, id }: { label: string; shape?: keyof typeof SHAPES; onClose: () => void; children: (close: () => void) => ReactNode; id?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const closing = useRef(false)
  const close = () => {
    if (closing.current) return
    closing.current = true
    ref.current?.classList.add('closing')
    setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140)
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={label}
      className={`overflow-hidden bg-surface p-0 shadow-float ${SHAPES[shape]}`}
      onCancel={(e) => {
        if (e.target !== ref.current) return
        e.preventDefault()
        close()
      }}
      onClose={(e) => {
        // Pressing Escape twice closes a dialog without asking first.
        if (e.target === ref.current && !ref.current.open && !closing.current) onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && close()}
    >
      <div className="flex h-full max-h-[inherit] flex-col">{children(close)}</div>
    </dialog>
  )
}

export function Confirm({ title, body, actions, onClose }: { title: string; body: ReactNode; actions: { label: string; run: () => void; variant?: ButtonProps['variant'] }[]; onClose: () => void }) {
  return (
    <Dialog label={title} onClose={onClose}>
      {() => (
        <div className="safe-bottom overflow-y-auto">
          <div className="p-6">
            <h2 className="text-xl font-bold">{title}</h2>
            <div className="mt-2 text-[0.9375rem] leading-6 text-muted">{body}</div>
            <div className="mt-6 flex flex-col gap-2">
              {actions.map((a) => (
                <Button key={a.label} variant={a.variant} onClick={() => { onClose(); a.run() }}>{a.label}</Button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-sunk">
      <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${percent}%` }} />
    </div>
  )
}

export function EmptyState({ title, body, children, picture }: { title: string; body?: string; children?: ReactNode; picture?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center sm:py-24">
      {picture}
      <h2 className="text-2xl font-bold text-balance">{title}</h2>
      {body && <p className="mt-3 leading-6 text-pretty text-muted">{body}</p>}
      {children && <div className="mt-8 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}

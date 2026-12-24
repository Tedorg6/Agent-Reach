import { CircleCheck, TriangleAlert, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dismissToast, toasts, type Toast } from '../state/toasts'

const TOAST_MS = 6000

export function Toasts() {
  const list = toasts.use((s) => s.list)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-28">
      {list.map((t) => <ToastItem key={t.id} toast={t} />)}
    </div>
  )
}

function ToastItem({ toast }: { toast: Toast }) {
  // Stays while the pointer or keyboard is on it, so Undo never vanishes from under you.
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => dismissToast(toast.id), TOAST_MS)
    return () => clearTimeout(timer)
  }, [held, toast.id])
  return (
    <div
      className="toast pointer-events-auto flex min-h-14 w-full max-w-sm items-center gap-3 rounded-2xl border border-line bg-surface py-1 pr-1 pl-4 shadow-float"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {toast.tone === 'used' && <CircleCheck size={20} aria-hidden className="shrink-0 text-used" />}
      {toast.tone === 'error' && <TriangleAlert size={20} aria-hidden className="shrink-0 text-accent" />}
      <p className="min-w-0 flex-1 py-2 text-[0.9375rem] leading-5 font-medium">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          className="min-h-11 rounded-xl px-4 text-[0.9375rem] font-bold underline decoration-accent decoration-2 underline-offset-4 hover:bg-sunk"
          onClick={() => {
            dismissToast(toast.id)
            toast.action!.run()
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="inline-flex size-11 items-center justify-center rounded-xl text-muted hover:bg-sunk" onClick={() => dismissToast(toast.id)}>
        <X size={18} aria-hidden />
      </button>
    </div>
  )
}

import { createStore } from './create-store'

export interface Toast {
  id: number
  message: string
  tone: 'plain' | 'used' | 'error'
  action?: { label: string; run: () => void }
}

export const toasts = createStore<{ list: Toast[] }>({ list: [] })
let nextId = 1

export function showToast(message: string, options: Partial<Pick<Toast, 'tone' | 'action'>> = {}) {
  const toast: Toast = { id: nextId++, message, tone: 'plain', ...options }
  toasts.set({ list: [...toasts.get().list, toast].slice(-3) })
}

export const dismissToast = (id: number) => toasts.set({ list: toasts.get().list.filter((t) => t.id !== id) })

'use client'
/**
 * Central de notificações: alertas reais do backend (GET /api/alerts + evento SSE `alert`)
 * e toasts da interface (`showToast`, usado pelos cards ao acionar capacidades).
 */
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl, resolveMediaUrl } from '@/config/api'
import { realtimeClient } from '@/services/realtimeClient'
import type { AlertRecord } from '@/types/devices'
import { authFetch, withToken } from '@/utils/authFetch'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export type AlertItem = AlertRecord

type Toast = { id: string; title: string; message?: string; kind: 'success' | 'error' | 'info' | 'warning' | 'critical' }

// ── Store simples (alertas + toasts) compartilhado entre componentes ───────────
let alerts: AlertRecord[] = []
let toasts: Toast[] = []
let lastReadAt = 0
const subscribers = new Set<() => void>()
let snapshot = { alerts, toasts, lastReadAt }
const emit = () => {
  snapshot = { alerts, toasts, lastReadAt }
  subscribers.forEach(fn => fn())
}
const subscribe = (fn: () => void) => {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}
const getSnapshot = () => snapshot
const serverSnapshot = { alerts: [] as AlertRecord[], toasts: [] as Toast[], lastReadAt: 0 }

export function showToast(title: string, kind: Toast['kind'] = 'info', message?: string) {
  const toast: Toast = { id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, message, kind }
  toasts = [toast, ...toasts].slice(0, 4)
  emit()
  setTimeout(() => {
    toasts = toasts.filter(t => t.id !== toast.id)
    emit()
  }, kind === 'critical' ? 9000 : 4500)
}

let started = false
function startAlertFeed() {
  if (started || typeof window === 'undefined') return
  started = true
  lastReadAt = Number(localStorage.getItem('smartfrank_alerts_read_at') || 0)
  void authFetch(apiUrl('/api/alerts?limit=50'))
    .then(r => (r.ok ? r.json() : { alerts: [] }))
    .then((d: { alerts?: AlertRecord[] }) => {
      alerts = d.alerts ?? []
      emit()
    })
    .catch(() => undefined)
  realtimeClient.on('alert', data => {
    const a = data as AlertRecord
    if (!a?.id || alerts.some(x => x.id === a.id)) return
    alerts = [a, ...alerts].slice(0, 100)
    emit()
    showToast(a.title, a.level === 'critical' ? 'critical' : a.level === 'warning' ? 'warning' : 'info', a.message)
    if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
      try {
        new Notification(a.title, { body: a.message, icon: '/icon.svg' })
      } catch {
        // navegador sem suporte a Notification no contexto atual
      }
    }
  })
}

function useNotificationStore() {
  useEffect(startAlertFeed, [])
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot)
}

const KIND_STYLE: Record<Toast['kind'], string> = {
  success: 'border-emerald-500/40 text-emerald-300',
  error: 'border-rose-500/40 text-rose-300',
  warning: 'border-amber-500/40 text-amber-300',
  critical: 'border-rose-500/70 text-rose-200 bg-rose-950/80',
  info: 'border-cyan-500/40 text-cyan-200',
}
const KIND_ICON: Record<Toast['kind'], string> = {
  success: 'checkCircle',
  error: 'warning',
  warning: 'warning',
  critical: 'alerts',
  info: 'info',
}

/** Toasts flutuantes no topo (montado uma vez no layout). */
export function GlobalTopFloatingToast() {
  const { toasts: list } = useNotificationStore()
  if (list.length === 0) return null
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-[min(92vw,420px)] pointer-events-none">
      {list.map(t => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto rounded-lg border bg-zinc-900/95 backdrop-blur px-3.5 py-2.5 shadow-xl flex items-start gap-2.5 animate-fadeIn ${KIND_STYLE[t.kind]}`}
        >
          <AppIcon name={KIND_ICON[t.kind]} size={16} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold leading-snug">{t.title}</p>
            {t.message && <p className="text-[11px] text-zinc-300 leading-snug mt-0.5 break-words">{t.message}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

const LEVEL_DOT: Record<AlertRecord['level'], string> = {
  info: 'bg-cyan-400',
  warning: 'bg-amber-400',
  critical: 'bg-rose-500',
}

/** Sininho com contador e lista dos alertas recentes. */
export default function NotificationCenter() {
  const { alerts: list, lastReadAt: readAt } = useNotificationStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const unread = list.filter(a => Date.parse(a.at) > readAt).length

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next) {
      lastReadAt = Date.now()
      localStorage.setItem('smartfrank_alerts_read_at', String(lastReadAt))
      emit()
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    }
  }

  const clearAll = async () => {
    const res = await authFetch(apiUrl('/api/alerts'), { method: 'DELETE' })
    if (res.ok) {
      alerts = []
      emit()
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-label={`Notificações${unread ? ` (${unread} novas)` : ''}`}
        className="relative p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-black dark:hover:text-white cursor-pointer"
      >
        <AppIcon name="alerts" size={16} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(92vw,360px)] max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl z-[60]">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-zinc-800 sticky top-0 bg-white dark:bg-zinc-950">
            <p className="text-xs font-bold text-black dark:text-zinc-100">Alertas recentes</p>
            {list.length > 0 && (
              <button onClick={clearAll} className="text-[10px] font-semibold text-zinc-500 hover:text-rose-500 cursor-pointer">
                Limpar
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-zinc-500">Nenhum alerta por enquanto.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-900">
              {list.slice(0, 30).map(a => (
                <li key={a.id} className="px-3 py-2.5 flex gap-2.5">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${LEVEL_DOT[a.level]}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-xs font-bold text-black dark:text-zinc-100 truncate">{a.title}</p>
                      <span className="text-[9px] font-mono text-zinc-500 shrink-0">
                        {new Date(a.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 break-words">{a.message}</p>
                    {a.snapshotUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={withToken(resolveMediaUrl(a.snapshotUrl))} alt="Foto do alerta" className="mt-1.5 rounded border border-zinc-800 max-h-28" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

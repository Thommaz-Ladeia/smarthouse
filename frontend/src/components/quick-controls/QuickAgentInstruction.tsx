'use client'
/** Instrução rápida para a IA (POST /api/agentic/command). Aceita agendamento: "apague a luz em 10 minutos". */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import type { ScheduledTask } from '@/types/agentic'
import { apiJson } from '@/utils/authFetch'
import { useState } from 'react'

interface CommandResult {
  response: string
  scheduledTask?: ScheduledTask
}

export default function QuickAgentInstruction({ suggestions = [] }: { suggestions?: string[] }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [history, setHistory] = useState<Array<{ q: string; a: string; scheduled?: boolean }>>([])

  const send = async (command: string) => {
    if (!command.trim() || sending) return
    setSending(true)
    try {
      const r = await apiJson<CommandResult>(apiUrl('/api/agentic/command'), { method: 'POST', body: JSON.stringify({ command: command.trim() }) })
      setHistory(h => [{ q: command.trim(), a: r.response, scheduled: Boolean(r.scheduledTask) }, ...h].slice(0, 5))
      setText('')
    } catch (e) {
      showToast('A IA não respondeu', 'error', (e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-2.5">
      <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
        <AppIcon name="sparkles" size={15} className="text-cyan-400" /> Instrução para a IA
      </p>
      <form
        onSubmit={e => {
          e.preventDefault()
          void send(text)
        }}
        className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 pl-2.5 pr-1 focus-within:border-cyan-600"
      >
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          disabled={sending}
          placeholder="Ex: 'Apague a luz da sala' ou 'Ligue a TV em 10 minutos'"
          className="flex-1 bg-transparent py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none disabled:opacity-50"
        />
        <button type="submit" disabled={sending || !text.trim()} className="p-2 rounded-md bg-cyan-600 text-white cursor-pointer disabled:opacity-40" aria-label="Enviar">
          {sending ? <span className="block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <AppIcon name="send" size={14} />}
        </button>
      </form>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map(s => (
            <button
              key={s}
              type="button"
              disabled={sending}
              onClick={() => send(s)}
              className="px-2 py-1 rounded-full border border-zinc-800 text-[10px] text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {history.length > 0 && (
        <ul className="space-y-1.5">
          {history.map((h, i) => (
            <li key={i} className="text-[11px] leading-snug">
              <p className="text-zinc-500">› {h.q}</p>
              <p className={h.scheduled ? 'text-amber-300' : 'text-zinc-200'}>{h.a}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

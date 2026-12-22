'use client'
/** Canais de emergência (Telegram, WhatsApp, ligação), severidade mínima, teste e histórico de envios. */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { apiJson } from '@/utils/authFetch'
import { useCallback, useEffect, useState } from 'react'
import { Switch } from './devices/controls'

interface EmergencyConfig {
  phoneNumber: string
  whatsappEnabled: boolean
  phoneCallEnabled: boolean
  activeChannel: 'telegram' | 'whatsapp' | 'both'
  minSeverity: 'critical' | 'action' | 'warning'
  lastTriggered: string | null
}
interface TelegramConfig {
  enabled: boolean
  isConfigured: boolean
  chatId: string
  hasToken: boolean
  lastSent: string | null
}
interface EmergencyLog {
  id: string
  at: string
  type: 'telegram' | 'whatsapp' | 'call'
  status: 'sent' | 'failed'
  message: string
  details?: string
}

const input = 'w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600'
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })

export default function EmergencyAlertSettings() {
  const [cfg, setCfg] = useState<EmergencyConfig | null>(null)
  const [tg, setTg] = useState<TelegramConfig | null>(null)
  const [logs, setLogs] = useState<EmergencyLog[]>([])
  const [tgForm, setTgForm] = useState({ botToken: '', chatId: '' })
  const [phone, setPhone] = useState('')
  const [testing, setTesting] = useState(false)

  const load = useCallback(async () => {
    const [c, t, l] = await Promise.all([
      apiJson<EmergencyConfig>(apiUrl('/api/emergency/config')),
      apiJson<TelegramConfig>(apiUrl('/api/emergency/telegram')),
      apiJson<{ logs: EmergencyLog[] }>(apiUrl('/api/emergency/logs')),
    ])
    setCfg(c)
    setPhone(c.phoneNumber)
    setTg(t)
    setLogs(l.logs)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load().catch(e => showToast('Não foi possível carregar a configuração de emergência', 'error', (e as Error).message))
  }, [load])

  const update = async (patch: Partial<EmergencyConfig>) => {
    try {
      setCfg(await apiJson<EmergencyConfig>(apiUrl('/api/emergency/config'), post(patch)))
    } catch (e) {
      showToast('Não foi possível salvar', 'error', (e as Error).message)
    }
  }
  const saveTelegram = async () => {
    try {
      const body = Object.fromEntries(Object.entries(tgForm).filter(([, v]) => v.trim()))
      const r = await apiJson<{ config: TelegramConfig }>(apiUrl('/api/emergency/telegram'), post(body))
      setTg(r.config)
      setTgForm({ botToken: '', chatId: '' })
      showToast('Telegram salvo', 'success')
    } catch (e) {
      showToast('Não foi possível salvar o Telegram', 'error', (e as Error).message)
    }
  }
  const test = async () => {
    setTesting(true)
    try {
      const r = await apiJson<{ success: boolean; telegram: string; whatsapp: string; call: string }>(apiUrl('/api/emergency/test'), post({}))
      showToast(r.success ? 'Alerta de teste enviado' : 'Nenhum canal enviou o teste', r.success ? 'success' : 'error', `Telegram: ${r.telegram} · WhatsApp: ${r.whatsapp} · Ligação: ${r.call}`)
      void load()
    } finally {
      setTesting(false)
    }
  }

  if (!cfg) return <p className="text-xs text-zinc-500">Carregando configuração de emergência…</p>
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <AppIcon name="siren" size={15} className="text-rose-400" /> Alertas de emergência
        </p>
        <button type="button" onClick={test} disabled={testing} className="px-2.5 py-1 rounded-md border border-zinc-700 text-xs text-zinc-200 hover:border-rose-600 cursor-pointer disabled:opacity-50">
          {testing ? 'Enviando…' : 'Enviar teste'}
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-2 text-xs text-zinc-300">
        <label className="space-y-1">
          <span className="text-[11px] text-zinc-500">Canal principal</span>
          <select className={input} value={cfg.activeChannel} onChange={e => update({ activeChannel: e.target.value as EmergencyConfig['activeChannel'] })}>
            <option value="telegram">Telegram</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="both">Telegram + WhatsApp</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-zinc-500">Enviar a partir de</span>
          <select className={input} value={cfg.minSeverity} onChange={e => update({ minSeverity: e.target.value as EmergencyConfig['minSeverity'] })}>
            <option value="critical">Somente críticos</option>
            <option value="action">Ações e críticos</option>
            <option value="warning">Todos (inclui avisos)</option>
          </select>
        </label>
      </div>

      <div className="space-y-2 p-2.5 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-zinc-200">Telegram</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${tg?.isConfigured ? 'bg-emerald-950 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
            {tg?.isConfigured ? `Configurado (chat ${tg.chatId})` : 'Não configurado'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <input className={input} type="password" placeholder="Token do bot (@BotFather)" value={tgForm.botToken} onChange={e => setTgForm(f => ({ ...f, botToken: e.target.value }))} />
          <input className={input} placeholder="Chat ID" value={tgForm.chatId} onChange={e => setTgForm(f => ({ ...f, chatId: e.target.value }))} />
        </div>
        <button type="button" onClick={saveTelegram} disabled={!tgForm.botToken && !tgForm.chatId} className="px-2.5 py-1 rounded-md bg-cyan-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-40">
          Salvar Telegram
        </button>
      </div>

      <div className="space-y-2 p-2.5 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <p className="text-xs font-semibold text-zinc-200">WhatsApp e ligação (Twilio)</p>
        <div className="flex gap-1.5">
          <input className={input} placeholder="+5511999999999" value={phone} onChange={e => setPhone(e.target.value)} />
          <button type="button" onClick={() => update({ phoneNumber: phone.trim() })} disabled={phone.trim() === cfg.phoneNumber} className="px-2.5 rounded-md border border-zinc-700 text-xs text-zinc-200 cursor-pointer disabled:opacity-40">
            Salvar
          </button>
        </div>
        <div className="flex items-center justify-between text-xs text-zinc-300">
          <span>Enviar WhatsApp</span>
          <Switch checked={cfg.whatsappEnabled} onChange={v => update({ whatsappEnabled: v })} label="WhatsApp" />
        </div>
        <div className="flex items-center justify-between text-xs text-zinc-300">
          <span>Ligar em alertas críticos</span>
          <Switch checked={cfg.phoneCallEnabled} onChange={v => update({ phoneCallEnabled: v })} label="Ligação" />
        </div>
        <p className="text-[10px] text-zinc-500">Requer TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN (e TWILIO_VOICE_NUMBER para ligações) no backend/.env.</p>
      </div>

      {logs.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-zinc-400">Últimos envios</p>
          <ul className="space-y-1 max-h-52 overflow-y-auto">
            {logs.slice(0, 20).map(l => (
              <li key={l.id} className="flex items-start gap-2 text-[11px]">
                <AppIcon name={l.status === 'sent' ? 'checkCircle' : 'warning'} size={12} className={`mt-0.5 shrink-0 ${l.status === 'sent' ? 'text-emerald-400' : 'text-rose-400'}`} />
                <span className="min-w-0">
                  <span className="text-zinc-300">
                    {l.type} · {new Date(l.at).toLocaleString('pt-BR')}
                  </span>
                  <span className="block text-zinc-500 break-words">{l.details}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

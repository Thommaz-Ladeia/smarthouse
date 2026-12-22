'use client'
/** Credenciais das integrações de nuvem (Tuya e LG ThinQ), salvas em backend/data. */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { apiJson } from '@/utils/authFetch'
import { useEffect, useState } from 'react'
import { ActionButton } from './controls'

const input = 'w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600'

function Status({ ok }: { ok: boolean }) {
  return (
    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${ok ? 'bg-emerald-950 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
      {ok ? 'Configurado' : 'Não configurado'}
    </span>
  )
}

function TuyaSettings() {
  const [cfg, setCfg] = useState<{ isConfigured: boolean; clientIdMasked: string; endpoint: string; uid?: string } | null>(null)
  const [form, setForm] = useState({ clientId: '', clientSecret: '', uid: '', endpoint: '' })
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    apiJson<typeof cfg>(apiUrl('/api/drivers/tuya-light/config')).then(setCfg).catch(() => setCfg(null))
  }, [])
  const save = async () => {
    setSaving(true)
    try {
      const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v.trim()))
      const r = await apiJson<{ config: NonNullable<typeof cfg> }>(apiUrl('/api/drivers/tuya-light/config'), { method: 'POST', body: JSON.stringify(body) })
      setCfg(r.config)
      setForm({ clientId: '', clientSecret: '', uid: '', endpoint: '' })
      showToast('Credenciais Tuya salvas', 'success')
    } catch (e) {
      showToast('Não foi possível salvar', 'error', (e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="space-y-2 p-3 rounded-lg border border-zinc-800 bg-zinc-950/50">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-zinc-200">Tuya Cloud (lâmpadas e câmeras)</p>
        <Status ok={Boolean(cfg?.isConfigured)} />
      </div>
      {cfg?.isConfigured && <p className="text-[10px] text-zinc-500">Client ID {cfg.clientIdMasked} · {cfg.endpoint}</p>}
      <div className="grid sm:grid-cols-2 gap-1.5">
        <input className={input} placeholder="Client ID" value={form.clientId} onChange={e => setForm(f => ({ ...f, clientId: e.target.value }))} />
        <input className={input} placeholder="Client Secret" type="password" value={form.clientSecret} onChange={e => setForm(f => ({ ...f, clientSecret: e.target.value }))} />
        <input className={input} placeholder="UID do app (opcional)" value={form.uid} onChange={e => setForm(f => ({ ...f, uid: e.target.value }))} />
        <input className={input} placeholder="Endpoint (ex: https://openapi.tuyaus.com)" value={form.endpoint} onChange={e => setForm(f => ({ ...f, endpoint: e.target.value }))} />
      </div>
      <ActionButton onClick={save} busy={saving} disabled={!form.clientId || !form.clientSecret} variant="primary">
        Salvar Tuya
      </ActionButton>
    </div>
  )
}

function ThinqSettings() {
  const [cfg, setCfg] = useState<{ isConfigured: boolean; countryCode?: string } | null>(null)
  const [patToken, setPat] = useState('')
  const [countryCode, setCountry] = useState('BR')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    apiJson<typeof cfg>(apiUrl('/api/drivers/lg-thinq/config')).then(setCfg).catch(() => setCfg(null))
  }, [])
  const save = async () => {
    setSaving(true)
    try {
      const r = await apiJson<{ config: NonNullable<typeof cfg> }>(apiUrl('/api/drivers/lg-thinq/config'), {
        method: 'POST',
        body: JSON.stringify({ patToken: patToken.trim(), countryCode: countryCode.trim().toUpperCase() }),
      })
      setCfg(r.config)
      setPat('')
      showToast('Token LG ThinQ salvo', 'success')
    } catch (e) {
      showToast('Não foi possível salvar', 'error', (e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="space-y-2 p-3 rounded-lg border border-zinc-800 bg-zinc-950/50">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-zinc-200">LG ThinQ (eletrodomésticos)</p>
        <Status ok={Boolean(cfg?.isConfigured)} />
      </div>
      <div className="grid grid-cols-[1fr_70px] gap-1.5">
        <input className={input} placeholder="Personal Access Token (connect-pat.lgthinq.com)" type="password" value={patToken} onChange={e => setPat(e.target.value)} />
        <input className={input} placeholder="País" maxLength={2} value={countryCode} onChange={e => setCountry(e.target.value)} />
      </div>
      <ActionButton onClick={save} busy={saving} disabled={patToken.trim().length < 10} variant="primary">
        Salvar ThinQ
      </ActionButton>
    </div>
  )
}

export default function IntegrationSettings({ driverTypes }: { driverTypes: string[] }) {
  const [open, setOpen] = useState(false)
  const hasTuya = driverTypes.some(t => t.startsWith('tuya-'))
  const hasThinq = driverTypes.includes('lg-thinq')
  if (!hasTuya && !hasThinq) return null
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
      <button type="button" onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between cursor-pointer">
        <span className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <AppIcon name="settings" size={15} className="text-cyan-400" /> Integrações de nuvem
        </span>
        <AppIcon name={open ? 'chevronUp' : 'chevronDown'} size={15} className="text-zinc-400" />
      </button>
      {open && (
        <div className="grid lg:grid-cols-2 gap-3">
          {hasTuya && <TuyaSettings />}
          {hasThinq && <ThinqSettings />}
        </div>
      )}
    </section>
  )
}

'use client'
/** Smart TV LG webOS: energia, volume, canais, controle direcional, apps e pareamento. */
import AppIcon from '@/components/ui/AppIcon'
import { showToast } from '@/components/NotificationCenter'
import { apiUrl } from '@/config/api'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { apiJson } from '@/utils/authFetch'
import { useState } from 'react'
import { ActionButton, bool, CardShell, CommitSlider, num } from './controls'
import { useCapability } from './useCapability'

const APPS = [
  { id: 'netflix', name: 'Netflix' },
  { id: 'youtube.leanback.v4', name: 'YouTube' },
  { id: 'amazon', name: 'Prime Video' },
  { id: 'com.webos.app.livetv', name: 'TV ao vivo' },
]

export default function LgTvCard({ device, driver }: { device: DeviceInstance; driver: DriverInfo }) {
  const { run, refresh, busy } = useCapability(device)
  const s = device.state
  const [toast, setToast] = useState('')
  const [pairing, setPairing] = useState(false)
  const paired = Boolean(device.config.clientKey)
  const btn = (button: string) => run('remote_button', { button }, { silent: true })

  const pair = async () => {
    setPairing(true)
    showToast('Aceite o pedido de pareamento na TV', 'info', 'Use o controle remoto da TV para confirmar.')
    try {
      const r = await apiJson<{ success: boolean; message: string }>(apiUrl('/api/drivers/lg-webos/pair'), {
        method: 'POST',
        body: JSON.stringify({ deviceId: device.id }),
      })
      showToast(r.message, r.success ? 'success' : 'error')
    } catch (e) {
      showToast('Falha no pareamento', 'error', (e as Error).message)
    } finally {
      setPairing(false)
    }
  }

  return (
    <CardShell device={device} driver={driver} onRefresh={refresh} refreshing={busy === '__refresh'}>
      {!paired && (
        <div className="p-2.5 rounded-lg border border-amber-700/60 bg-amber-950/30 text-[11px] text-amber-200 flex items-center justify-between gap-2">
          <span>TV ainda não pareada com o smartfrank.</span>
          <ActionButton onClick={pair} busy={pairing} variant="primary">
            Parear
          </ActionButton>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        <ActionButton onClick={() => run('power_on')} busy={busy === 'power_on'} title="Liga via Wake-on-LAN (requer MAC)">
          <AppIcon name="zap" size={13} /> Ligar
        </ActionButton>
        <ActionButton onClick={() => run('power_off')} busy={busy === 'power_off'} variant="danger">
          Desligar
        </ActionButton>
        <ActionButton onClick={() => run('home', {}, { silent: true })}>
          <AppIcon name="home" size={13} /> Início
        </ActionButton>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex-1">
          <CommitSlider label="Volume" unit="" value={num(s.volume, 10)} disabled={busy === 'set_volume'} onCommit={v => run('set_volume', { volume: v })} />
        </div>
        <ActionButton onClick={() => run('set_mute', { mute: !bool(s.muted) })} title={bool(s.muted) ? 'Tirar do mudo' : 'Mudo'}>
          <AppIcon name={bool(s.muted) ? 'mute' : 'volume'} size={14} />
        </ActionButton>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-3 items-center">
        <div className="grid grid-cols-3 gap-1 w-32 mx-auto">
          <span />
          <ActionButton onClick={() => btn('UP')} title="Cima">
            <AppIcon name="up" size={14} />
          </ActionButton>
          <span />
          <ActionButton onClick={() => btn('LEFT')} title="Esquerda">
            <AppIcon name="left" size={14} />
          </ActionButton>
          <ActionButton onClick={() => btn('ENTER')} variant="primary" title="OK">
            OK
          </ActionButton>
          <ActionButton onClick={() => btn('RIGHT')} title="Direita">
            <AppIcon name="right" size={14} />
          </ActionButton>
          <ActionButton onClick={() => btn('BACK')} title="Voltar">
            <AppIcon name="back" size={14} />
          </ActionButton>
          <ActionButton onClick={() => btn('DOWN')} title="Baixo">
            <AppIcon name="down" size={14} />
          </ActionButton>
          <ActionButton onClick={() => btn('MENU')} title="Menu">
            <AppIcon name="menu" size={14} />
          </ActionButton>
        </div>
        <div className="flex flex-col gap-1">
          <ActionButton onClick={() => run('volume_up', {}, { silent: true })}>Vol +</ActionButton>
          <ActionButton onClick={() => run('volume_down', {}, { silent: true })}>Vol −</ActionButton>
          <ActionButton onClick={() => run('channel_up', {}, { silent: true })}>Canal +</ActionButton>
          <ActionButton onClick={() => run('channel_down', {}, { silent: true })}>Canal −</ActionButton>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {(['play', 'pause', 'stop'] as const).map(a => (
          <ActionButton key={a} onClick={() => run('media_control', { action: a }, { silent: true })}>
            <AppIcon name={a === 'play' ? 'play' : a === 'pause' ? 'pause' : 'square'} size={13} />
          </ActionButton>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {APPS.map(app => (
          <ActionButton key={app.id} onClick={() => run('launch_app', { appId: app.id })} className={s.currentApp === app.id ? 'border-cyan-600' : ''}>
            {app.name}
          </ActionButton>
        ))}
      </div>

      <form
        className="flex gap-1.5"
        onSubmit={e => {
          e.preventDefault()
          if (toast.trim()) void run('show_toast', { message: toast.trim() }).then(r => r.success && setToast(''))
        }}
      >
        <input
          value={toast}
          onChange={e => setToast(e.target.value)}
          placeholder="Mensagem na tela da TV"
          className="flex-1 px-2 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600"
        />
        <button type="submit" className="px-2.5 rounded-md bg-cyan-600 text-white text-xs font-semibold cursor-pointer">
          <AppIcon name="send" size={13} />
        </button>
      </form>
    </CardShell>
  )
}

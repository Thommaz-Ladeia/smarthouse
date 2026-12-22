'use client'
/**
 * Câmera Tuya 360°: vídeo ao vivo (HLS via proxy do backend), PTZ, presets, ajustes e fotos.
 * Enquanto o vídeo toca, envia um frame a cada 5 s para o backend (usado pela visão computacional).
 */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl, resolveMediaUrl } from '@/config/api'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { apiJson, authFetch, withToken } from '@/utils/authFetch'
import type Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActionButton, bool, CardShell, CommitSlider, num, ToggleRow } from './controls'
import { useCapability } from './useCapability'

type Direction = 'up' | 'down' | 'left' | 'right' | 'up_left' | 'up_right' | 'down_left' | 'down_right'
interface Snapshot {
  id: string
  at: string
  reason: string
  url: string
}
interface Preset {
  name: string
  directions?: string[]
}

const DRIVER_API = '/api/drivers/tuya-camera'
const FRAME_SYNC_MS = 5000

const TOGGLES: Array<{ cap: string; key: string; label: string; icon: string }> = [
  { cap: 'set_privacy', key: 'privacyMode', label: 'Modo privacidade', icon: 'eyeOff' },
  { cap: 'set_motion_detection', key: 'motionDetection', label: 'Detecção de movimento', icon: 'radar' },
  { cap: 'set_motion_tracking', key: 'motionTracking', label: 'Rastrear movimento', icon: 'target' },
  { cap: 'set_cruise', key: 'cruise', label: 'Patrulha 360°', icon: 'repeat' },
  { cap: 'set_siren', key: 'siren', label: 'Sirene', icon: 'siren' },
  { cap: 'set_flip', key: 'flip', label: 'Inverter imagem', icon: 'flip' },
  { cap: 'set_recording', key: 'recording', label: 'Gravar no cartão', icon: 'database' },
  { cap: 'set_sound_detection', key: 'soundDetection', label: 'Detecção de som', icon: 'volume' },
  { cap: 'set_indicator_led', key: 'indicatorLed', label: 'Luz indicadora', icon: 'lightbulb' },
  { cap: 'set_presence_snapshot', key: 'presenceSnapshot', label: 'Foto ao detectar presença', icon: 'snapshot' },
]

export default function TuyaCameraCard({ device, driver }: { device: DeviceInstance; driver: DriverInfo }) {
  const { run, refresh, busy } = useCapability(device)
  const s = device.state
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [live, setLive] = useState<'off' | 'loading' | 'playing' | 'error'>('off')
  const [streamError, setStreamError] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const moves = useRef<string[]>([])
  const presets: Preset[] = Array.isArray(s.presets) ? (s.presets as Preset[]) : []

  const loadSnapshots = useCallback(async () => {
    try {
      const r = await apiJson<{ snapshots: Snapshot[] }>(apiUrl(`${DRIVER_API}/snapshots?deviceId=${encodeURIComponent(device.id)}`))
      setSnapshots(r.snapshots.slice(0, 12))
    } catch {
      // galeria opcional
    }
  }, [device.id])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial da galeria
    void loadSnapshots()
  }, [loadSnapshots, s.lastSnapshotUrl])

  const stopLive = useCallback(() => {
    hlsRef.current?.destroy()
    hlsRef.current = null
    if (videoRef.current) {
      videoRef.current.removeAttribute('src')
      videoRef.current.load()
    }
    setLive('off')
  }, [])

  const startLive = useCallback(
    async (forceRefresh = false) => {
      setLive('loading')
      setStreamError(null)
      try {
        const r = await apiJson<{ success: boolean; proxyUrl?: string; error?: string }>(
          apiUrl(`${DRIVER_API}/stream-url/${encodeURIComponent(device.id)}${forceRefresh ? '?refresh=1' : ''}`)
        )
        if (!r.success || !r.proxyUrl) throw new Error(r.error || 'Stream indisponível.')
        const src = withToken(apiUrl(r.proxyUrl))
        const video = videoRef.current
        if (!video) return
        const { default: HlsLib } = await import('hls.js')
        if (HlsLib.isSupported()) {
          const hls = new HlsLib({ lowLatencyMode: true, liveSyncDurationCount: 2 })
          hlsRef.current = hls
          hls.loadSource(src)
          hls.attachMedia(video)
          hls.on(HlsLib.Events.ERROR, (_e, data) => {
            if (data.fatal) {
              setLive('error')
              setStreamError('O stream caiu. Tente reconectar (a URL da Tuya expira em alguns minutos).')
              hls.destroy()
            }
          })
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src
        } else {
          throw new Error('Este navegador não reproduz HLS.')
        }
        await video.play().catch(() => undefined)
        setLive('playing')
      } catch (e) {
        setLive('error')
        setStreamError((e as Error).message)
      }
    },
    [device.id]
  )

  useEffect(() => () => hlsRef.current?.destroy(), [])

  // Envia frames periódicos ao backend enquanto o vídeo toca
  useEffect(() => {
    if (live !== 'playing') return
    const canvas = document.createElement('canvas')
    const timer = setInterval(() => {
      const v = videoRef.current
      if (!v || v.readyState < 2 || !v.videoWidth) return
      canvas.width = Math.min(960, v.videoWidth)
      canvas.height = Math.round((canvas.width / v.videoWidth) * v.videoHeight)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      try {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
        const imageBase64 = canvas.toDataURL('image/jpeg', 0.7)
        void authFetch(apiUrl(`${DRIVER_API}/sync-frame`), { method: 'POST', body: JSON.stringify({ deviceId: device.id, imageBase64 }) })
      } catch {
        // canvas bloqueado por CORS (HLS nativo do Safari): sem sincronização de frames
      }
    }, FRAME_SYNC_MS)
    return () => clearInterval(timer)
  }, [live, device.id])

  const move = (direction: Direction) => {
    // presets guardam só movimentos simples: diagonais viram dois passos
    moves.current.push(...direction.split('_'))
    void run('ptz_move', { direction }, { silent: true })
  }

  const savePreset = async () => {
    const name = window.prompt('Nome da posição (ex: porta, janela):')?.trim()
    if (!name) return
    if (moves.current.length === 0) {
      showToast('Mova a câmera com as setas antes de salvar a posição.', 'warning')
      return
    }
    const r = await run('save_preset', { name, directions: moves.current })
    if (r.success) moves.current = []
  }

  const deleteSnapshot = async (id: string) => {
    await authFetch(apiUrl(`${DRIVER_API}/snapshots/${encodeURIComponent(id)}`), { method: 'DELETE' })
    setSnapshots(list => list.filter(x => x.id !== id))
  }

  const pad: Array<Direction | null> = ['up_left', 'up', 'up_right', 'left', null, 'right', 'down_left', 'down', 'down_right']
  const arrow: Record<Direction, string> = { up: '↑', down: '↓', left: '←', right: '→', up_left: '↖', up_right: '↗', down_left: '↙', down_right: '↘' }

  return (
    <CardShell device={device} driver={driver} onRefresh={refresh} refreshing={busy === '__refresh'}>
      <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-zinc-800">
        <video ref={videoRef} muted playsInline className={`w-full h-full object-contain ${live === 'playing' ? '' : 'hidden'}`} />
        {live !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-4">
            {bool(s.privacyMode) && <p className="text-[11px] text-amber-300">Modo privacidade ativo: a câmera não transmite imagem.</p>}
            {streamError && <p className="text-[11px] text-rose-300">{streamError}</p>}
            <ActionButton onClick={() => startLive(live === 'error')} busy={live === 'loading'} variant="primary">
              <AppIcon name="play" size={13} /> {live === 'error' ? 'Reconectar' : 'Ver ao vivo'}
            </ActionButton>
          </div>
        )}
        {live === 'playing' && (
          <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/60 text-[10px] font-bold text-rose-300">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" /> AO VIVO
          </div>
        )}
        {live === 'playing' && (
          <button type="button" onClick={stopLive} className="absolute top-2 right-2 p-1 rounded bg-black/60 text-zinc-300 cursor-pointer" title="Parar vídeo">
            <AppIcon name="close" size={14} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-[auto_1fr] gap-3 items-start">
        <div className="grid grid-cols-3 gap-1 w-28">
          {pad.map((d, i) =>
            d ? (
              <ActionButton key={d} onClick={() => move(d)} title={`Mover ${d.replace('_', ' ')}`} className="!px-0">
                {arrow[d]}
              </ActionButton>
            ) : (
              <ActionButton key={i} onClick={() => run('ptz_move', { direction: 'stop' }, { silent: true })} title="Parar" variant="danger" className="!px-0">
                ■
              </ActionButton>
            )
          )}
        </div>
        <div className="space-y-1.5">
          <ActionButton onClick={() => run('snapshot', { reason: 'manual' })} busy={busy === 'snapshot'} className="w-full">
            <AppIcon name="snapshot" size={13} /> Tirar foto
          </ActionButton>
          <ActionButton onClick={savePreset} className="w-full" title="Salva a sequência de movimentos desde o último salvamento">
            <AppIcon name="pin" size={13} /> Salvar posição
          </ActionButton>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {presets.map(p => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => run('goto_preset', { name: p.name })}
                  className={`px-2 py-1 rounded-md border text-[10px] cursor-pointer ${
                    s.lastPreset === p.name ? 'border-cyan-500 text-cyan-200' : 'border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setShowSettings(v => !v)}
        className="w-full flex items-center justify-between text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer"
      >
        <span>Ajustes da câmera</span>
        <AppIcon name={showSettings ? 'chevronUp' : 'chevronDown'} size={14} />
      </button>
      {showSettings && (
        <div className="space-y-1.5">
          {TOGGLES.map(t => (
            <ToggleRow key={t.cap} label={t.label} icon={t.icon} checked={bool(s[t.key])} disabled={busy === t.cap} onChange={v => run(t.cap, { enabled: v })} />
          ))}
          <ToggleRow label="Microfone mudo" icon="mute" checked={bool(s.micMuted)} disabled={busy === 'set_mic_mute'} onChange={v => run('set_mic_mute', { muted: v })} />
          <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800 text-xs text-zinc-300">
            <span className="flex items-center gap-2">
              <AppIcon name="moon" size={14} className="text-zinc-400" /> Visão noturna
            </span>
            <select
              value={typeof s.nightVision === 'string' ? s.nightVision : 'auto'}
              onChange={e => run('set_night_vision', { mode: e.target.value })}
              className="px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs"
            >
              <option value="auto">Automática</option>
              <option value="on">Ligada</option>
              <option value="off">Desligada</option>
            </select>
          </label>
          <CommitSlider label="Volume do alto-falante" value={num(s.speakerVolume, 50)} onCommit={v => run('set_speaker_volume', { volume: v })} />
        </div>
      )}

      {snapshots.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-zinc-400">Fotos recentes</p>
          <div className="grid grid-cols-4 gap-1.5">
            {snapshots.map(snap => (
              <div key={snap.id} className="relative group">
                <a href={withToken(resolveMediaUrl(snap.url))} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={withToken(resolveMediaUrl(snap.url))}
                    alt={`Foto ${new Date(snap.at).toLocaleString('pt-BR')}`}
                    className="w-full aspect-video object-cover rounded border border-zinc-800"
                  />
                </a>
                <button
                  type="button"
                  onClick={() => deleteSnapshot(snap.id)}
                  title="Apagar foto"
                  className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/70 text-rose-300 opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <AppIcon name="trash" size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </CardShell>
  )
}

'use client'
/** Lâmpada Tuya: liga/desliga, brilho, temperatura de cor, cores e luz de presença. */
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { useState } from 'react'
import { ActionButton, bool, CardShell, CommitSlider, num, Switch, ToggleRow } from './controls'
import { useCapability } from './useCapability'

const PRESETS = [
  { name: 'Branco quente', mode: 'white' as const, temperature: 0, swatch: '#ffd59a' },
  { name: 'Branco frio', mode: 'white' as const, temperature: 100, swatch: '#e8f4ff' },
  { name: 'Vermelho', color: '#ff0000' },
  { name: 'Verde', color: '#00ff00' },
  { name: 'Azul', color: '#0066ff' },
  { name: 'Roxo', color: '#9b30ff' },
  { name: 'Laranja', color: '#ff7a00' },
  { name: 'Rosa', color: '#ff3fa4' },
]

export default function TuyaLightCard({ device, driver }: { device: DeviceInstance; driver: DriverInfo }) {
  const { run, refresh, busy } = useCapability(device)
  const s = device.state
  const isOn = bool(s.isOn)
  const color = typeof s.color === 'string' ? s.color : '#ffffff'
  const mode = s.mode === 'colour' ? 'colour' : 'white'
  const [custom, setCustom] = useState(color)

  return (
    <CardShell
      device={device}
      driver={driver}
      onRefresh={refresh}
      refreshing={busy === '__refresh'}
      headerRight={<Switch checked={isOn} disabled={busy === 'set_power'} onChange={v => run('set_power', { isOn: v })} label="Ligar/desligar" />}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-full border border-white/10 shrink-0 transition-all"
          style={{
            backgroundColor: isOn ? (mode === 'colour' ? color : '#fff4d6') : '#27272a',
            boxShadow: isOn ? `0 0 18px ${mode === 'colour' ? color : '#ffe9b0'}` : 'none',
            opacity: isOn ? Math.max(0.35, num(s.brightness, 100) / 100) : 1,
          }}
        />
        <div className="text-[11px] text-zinc-400 leading-relaxed">
          <p>
            {isOn ? 'Ligada' : 'Desligada'} · {mode === 'colour' ? `cor ${color}` : 'modo branco'}
          </p>
          <p>Brilho {num(s.brightness, 0)}%</p>
        </div>
      </div>

      <CommitSlider label="Brilho" value={num(s.brightness, 100)} disabled={busy === 'set_brightness'} onCommit={v => run('set_brightness', { brightness: v })} />
      <CommitSlider
        label="Temperatura (quente → frio)"
        value={num(s.temperature, 50)}
        disabled={busy === 'set_color_temperature'}
        onCommit={v => run('set_color_temperature', { temperature: v })}
      />

      <div className="grid grid-cols-4 gap-1.5">
        {PRESETS.map(p => (
          <button
            key={p.name}
            type="button"
            title={p.name}
            onClick={() => ('color' in p ? run('set_color', { color: p.color }) : run('set_color_temperature', { temperature: p.temperature }))}
            className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-950 hover:border-zinc-600 flex items-center gap-1.5 cursor-pointer"
          >
            <span className="w-3.5 h-3.5 rounded shrink-0 border border-white/20" style={{ backgroundColor: 'color' in p ? p.color : p.swatch }} />
            <span className="text-[10px] text-zinc-300 truncate">{p.name.split(' ')[0]}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input type="color" value={custom} onChange={e => setCustom(e.target.value)} className="h-8 w-12 rounded border border-zinc-800 bg-zinc-950" aria-label="Cor personalizada" />
        <ActionButton onClick={() => run('set_color', { color: custom })} busy={busy === 'set_color'} className="flex-1">
          Aplicar cor
        </ActionButton>
      </div>

      <div className="space-y-1.5">
        <ToggleRow
          label="Acender com presença"
          icon="radar"
          checked={bool(s.presenceTrigger)}
          disabled={busy === 'set_presence_trigger'}
          onChange={v => run('set_presence_trigger', { enabled: v })}
        />
        {bool(s.presenceTrigger) && (
          <label className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
            <span>Cor do alerta de presença</span>
            <input
              type="color"
              defaultValue={typeof s.presenceColor === 'string' ? s.presenceColor : '#ff0000'}
              onBlur={e => run('set_presence_color', { color: e.target.value })}
              className="h-7 w-10 rounded border border-zinc-800 bg-zinc-950"
            />
          </label>
        )}
      </div>
    </CardShell>
  )
}

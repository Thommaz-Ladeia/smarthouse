'use client'
/** Lava e seca LG ThinQ: estado do ciclo, tempo restante e comandos remotos. */
import AppIcon from '@/components/ui/AppIcon'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { ActionButton, bool, CardShell, num } from './controls'
import { useCapability } from './useCapability'

const CYCLES = [
  'Algodão Turbo 39 (AI DD)',
  'Rápido 14 min',
  'Carga Mista (Mix)',
  'Lavar + Secar',
  'Delicados / Seda',
  'Roupa de Cama',
  'Vapor Antialérgico',
  'Limpeza do Cesto',
]

const RUN_LABEL: Record<string, string> = {
  POWER_OFF: 'Desligada',
  STANDBY: 'Em espera',
  WASHING: 'Lavando',
  RINSING: 'Enxaguando',
  SPINNING: 'Centrifugando',
  DRYING: 'Secando',
  PAUSE: 'Pausada',
  COMPLETE: 'Ciclo concluído',
}

export default function LgWasherCard({ device, driver }: { device: DeviceInstance; driver: DriverInfo }) {
  const { run, refresh, busy } = useCapability(device)
  const s = device.state
  const runState = typeof s.runState === 'string' ? s.runState : 'POWER_OFF'
  const remain = num(s.remainTimeMinutes)
  const total = num(s.totalTimeMinutes)
  const progress = total > 0 ? Math.min(100, Math.round(((total - remain) / total) * 100)) : runState === 'COMPLETE' ? 100 : 0
  const running = ['WASHING', 'RINSING', 'SPINNING', 'DRYING'].includes(runState)
  const cycle = typeof s.cycleName === 'string' ? s.cycleName : ''

  return (
    <CardShell device={device} driver={driver} onRefresh={refresh} refreshing={busy === '__refresh'}>
      <div className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className={`text-sm font-bold ${runState === 'COMPLETE' ? 'text-emerald-400' : running ? 'text-cyan-300' : 'text-zinc-300'}`}>
            {RUN_LABEL[runState] ?? runState}
          </span>
          <span className="text-[11px] font-mono text-zinc-400">{remain > 0 ? `${remain} min restantes` : '—'}</span>
        </div>
        <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
          <div className="h-full bg-cyan-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-[11px] text-zinc-500">
          {typeof s.currentStep === 'string' ? s.currentStep : ''} {cycle && `· ${cycle}`}
          {s.remoteStart !== undefined && ` · início remoto ${bool(s.remoteStart) ? 'habilitado' : 'desabilitado'}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <ActionButton onClick={() => run('power', { on: runState === 'POWER_OFF' })} busy={busy === 'power'}>
          <AppIcon name="zap" size={13} /> {runState === 'POWER_OFF' ? 'Ligar' : 'Desligar'}
        </ActionButton>
        {running ? (
          <ActionButton onClick={() => run('pause')} busy={busy === 'pause'}>
            <AppIcon name="pause" size={13} /> Pausar
          </ActionButton>
        ) : runState === 'PAUSE' ? (
          <ActionButton onClick={() => run('resume')} busy={busy === 'resume'} variant="primary">
            <AppIcon name="play" size={13} /> Retomar
          </ActionButton>
        ) : (
          <ActionButton onClick={() => run('start')} busy={busy === 'start'} variant="primary">
            <AppIcon name="play" size={13} /> Iniciar
          </ActionButton>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-zinc-400">Programa</p>
        <div className="grid grid-cols-2 gap-1.5">
          {CYCLES.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => run('select_cycle', { cycle: c })}
              className={`px-2 py-1.5 rounded-lg border text-[10px] text-left truncate cursor-pointer ${
                cycle === c ? 'border-cyan-500 bg-zinc-800 text-cyan-200' : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <ActionButton onClick={() => run('complete_test')} busy={busy === 'complete_test'} title="Dispara o aviso de fim de ciclo (alerta + TVs)">
        Testar aviso de fim de ciclo
      </ActionButton>
    </CardShell>
  )
}

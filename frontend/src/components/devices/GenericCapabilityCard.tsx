'use client'
/**
 * Card genérico: gera controles a partir do JSON Schema de cada capacidade `action`.
 * Sem propriedades → botão; boolean → switch; number com limites → slider; enum → select;
 * string hex → seletor de cor; outra string → texto + botão. Várias propriedades → formulário.
 */
import type { DeviceInstance, DriverInfo, JsonSchemaProperty, ToolDescriptor } from '@/types/devices'
import { useState } from 'react'
import { ActionButton, CardShell, CommitSlider, Switch } from './controls'
import { useCapability } from './useCapability'

const HIDDEN = new Set(['deviceId', 'target'])
const HEX = /#|\[0-9a-fA-F\]|hex/i

export type FieldKind = 'boolean' | 'slider' | 'number' | 'enum' | 'color' | 'text' | 'unsupported'

export function fieldKind(p: JsonSchemaProperty): FieldKind {
  const t = Array.isArray(p.type) ? p.type.find(x => x !== 'null') : p.type
  if (p.enum?.length) return 'enum'
  if (t === 'boolean') return 'boolean'
  if (t === 'number' || t === 'integer') return p.minimum !== undefined && p.maximum !== undefined ? 'slider' : 'number'
  if (t === 'string') return p.pattern && HEX.test(p.pattern) ? 'color' : 'text'
  return 'unsupported'
}

export function visibleProps(tool: ToolDescriptor): Array<[string, JsonSchemaProperty]> {
  return Object.entries(tool.inputSchema.properties ?? {}).filter(([k]) => !HIDDEN.has(k))
}

const label = (tool: ToolDescriptor) => (tool.capability ?? tool.name).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())

function defaultFor(p: JsonSchemaProperty, current: unknown): unknown {
  if (current !== undefined) return current
  if (p.default !== undefined) return p.default
  switch (fieldKind(p)) {
    case 'boolean':
      return false
    case 'slider':
      return p.minimum ?? 0
    case 'enum':
      return p.enum?.[0]
    case 'color':
      return '#ffffff'
    default:
      return ''
  }
}

function FieldInput({
  name,
  prop,
  value,
  onChange,
}: {
  name: string
  prop: JsonSchemaProperty
  value: unknown
  onChange: (v: unknown) => void
}) {
  const kind = fieldKind(prop)
  const cls = 'w-full px-2 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600'
  switch (kind) {
    case 'boolean':
      return <Switch checked={value === true} onChange={onChange} label={name} />
    case 'slider':
    case 'number':
      return (
        <input
          type="number"
          className={cls}
          min={prop.minimum}
          max={prop.maximum}
          value={value === '' || value === undefined ? '' : Number(value)}
          onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        />
      )
    case 'enum':
      return (
        <select className={cls} value={String(value ?? '')} onChange={e => onChange(e.target.value)}>
          {prop.enum!.map(o => (
            <option key={String(o)} value={String(o)}>
              {String(o)}
            </option>
          ))}
        </select>
      )
    case 'color':
      return <input type="color" className="h-8 w-14 rounded border border-zinc-800 bg-zinc-950" value={String(value || '#ffffff')} onChange={e => onChange(e.target.value)} />
    case 'text':
      return <input type="text" className={cls} value={String(value ?? '')} placeholder={prop.description} onChange={e => onChange(e.target.value)} />
    default:
      return <span className="text-[10px] text-zinc-500">tipo não suportado na interface</span>
  }
}

/** Controle de uma capacidade. */
export function CapabilityControl({
  tool,
  device,
  run,
  busy,
}: {
  tool: ToolDescriptor
  device: DeviceInstance
  run: (cap: string, input?: Record<string, unknown>) => unknown
  busy: string | null
}) {
  const cap = tool.capability ?? tool.name
  const props = visibleProps(tool)
  const required = new Set(tool.inputSchema.required ?? [])
  const [form, setForm] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(props.map(([k, p]) => [k, defaultFor(p, device.state[k])]))
  )
  const isBusy = busy === cap

  if (props.length === 0) {
    return (
      <ActionButton onClick={() => run(cap)} busy={isBusy} title={tool.description}>
        {label(tool)}
      </ActionButton>
    )
  }

  if (props.length === 1) {
    const [key, prop] = props[0]
    const kind = fieldKind(prop)
    if (kind === 'boolean') {
      return (
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800" title={tool.description}>
          <span className="text-xs text-zinc-300 truncate">{label(tool)}</span>
          <Switch checked={device.state[key] === true} disabled={isBusy} onChange={v => run(cap, { [key]: v })} label={label(tool)} />
        </div>
      )
    }
    if (kind === 'slider') {
      return (
        <CommitSlider
          label={label(tool)}
          value={typeof device.state[key] === 'number' ? (device.state[key] as number) : (prop.minimum ?? 0)}
          min={prop.minimum}
          max={prop.maximum}
          unit=""
          disabled={isBusy}
          onCommit={v => run(cap, { [key]: v })}
        />
      )
    }
    if (kind === 'enum') {
      return (
        <label className="flex items-center justify-between gap-2 text-xs text-zinc-300" title={tool.description}>
          <span className="truncate">{label(tool)}</span>
          <select
            className="px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs"
            value={String(device.state[key] ?? '')}
            disabled={isBusy}
            onChange={e => run(cap, { [key]: e.target.value })}
          >
            <option value="" disabled>
              escolher…
            </option>
            {prop.enum!.map(o => (
              <option key={String(o)} value={String(o)}>
                {String(o)}
              </option>
            ))}
          </select>
        </label>
      )
    }
  }

  const missing = props.some(([k]) => required.has(k) && (form[k] === '' || form[k] === undefined))
  return (
    <form
      className="space-y-1.5 p-2.5 rounded-lg bg-zinc-950/60 border border-zinc-800"
      title={tool.description}
      onSubmit={e => {
        e.preventDefault()
        const input = Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== '' || required.has(k)))
        void run(cap, input)
      }}
    >
      <p className="text-[11px] font-semibold text-zinc-300">{label(tool)}</p>
      {props.map(([k, p]) => (
        <label key={k} className="flex items-center gap-2">
          <span className="text-[10px] text-zinc-500 w-20 shrink-0 truncate" title={p.description}>
            {k}
            {required.has(k) ? ' *' : ''}
          </span>
          <FieldInput name={k} prop={p} value={form[k]} onChange={v => setForm(f => ({ ...f, [k]: v }))} />
        </label>
      ))}
      <button
        type="submit"
        disabled={missing || isBusy}
        className="w-full px-2.5 py-1.5 rounded-lg border border-cyan-500 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isBusy ? 'Enviando…' : 'Enviar'}
      </button>
    </form>
  )
}

export default function GenericCapabilityCard({ device, driver }: { device: DeviceInstance; driver: DriverInfo }) {
  const { run, refresh, busy } = useCapability(device)
  const actions = driver.capabilities.filter(t => t.kind === 'action')
  const stateEntries = Object.entries(device.state).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))
  return (
    <CardShell device={device} driver={driver} onRefresh={refresh} refreshing={busy === '__refresh'}>
      {stateEntries.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
          {stateEntries.slice(0, 8).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 min-w-0">
              <dt className="text-zinc-500 truncate">{k}</dt>
              <dd className="font-mono text-zinc-200 truncate">{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="grid gap-2">
        {actions.map(t => (
          <CapabilityControl key={t.name} tool={t} device={device} run={run} busy={busy} />
        ))}
        {actions.length === 0 && <p className="text-xs text-zinc-500">Este driver não expõe ações.</p>}
      </div>
    </CardShell>
  )
}

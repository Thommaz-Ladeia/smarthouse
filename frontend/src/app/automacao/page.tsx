'use client'
import AgenticMonitor from '@/components/AgenticMonitor'
import QuickControls from '@/components/quick-controls/QuickControls'
import RealtimeChartPanel from '@/components/RealtimeChartPanel'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

const TABS = [
  { id: 'quick', label: 'Controles' },
  { id: 'agentic', label: 'IA Agêntica' },
  { id: 'charts', label: 'Histórico' },
]

function AutomacaoTabs() {
  const tab = useSearchParams()?.get('tab') ?? 'quick'
  return (
    <div className="space-y-3">
      {/* No celular a barra lateral some: abas no topo da página */}
      <nav className="lg:hidden flex rounded-lg border border-zinc-800 overflow-hidden">
        {TABS.map(t => (
          <Link
            key={t.id}
            href={`/automacao?tab=${t.id}`}
            className={`flex-1 text-center py-2 text-xs font-semibold ${tab === t.id ? 'bg-cyan-700 text-white' : 'text-zinc-400'}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'agentic' ? <AgenticMonitor /> : tab === 'charts' ? <RealtimeChartPanel /> : <QuickControls />}
    </div>
  )
}

export default function AutomacaoPage() {
  return (
    <div className="p-3 sm:p-6">
      <Suspense fallback={<p className="text-xs text-zinc-500">Carregando…</p>}>
        <AutomacaoTabs />
      </Suspense>
    </div>
  )
}

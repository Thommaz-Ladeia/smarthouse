'use client'

import AppLogo from '@/components/AppLogo'
import AppIcon from '@/components/ui/AppIcon'
import { realtimeClient, type RealtimeConnectionStatus } from '@/services/realtimeClient'
import { useScroll } from '@/context/ScrollContext'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'

const STATUS_LABEL: Record<RealtimeConnectionStatus, string> = {
  connected: 'Tempo real conectado',
  connecting: 'Conectando…',
  disconnected: 'Desconectado',
}
const STATUS_DOT: Record<RealtimeConnectionStatus, string> = {
  connected: 'bg-emerald-500 shadow-[0_0_6px_#10b981]',
  connecting: 'bg-amber-400 animate-pulse',
  disconnected: 'bg-rose-500',
}

const subIcon = (name: string) => <AppIcon name={name} size={16} className="shrink-0" />

const mainAutomationItems = [
  { id: 'quick', name: 'Controles Rápidos', icon: subIcon('quick') },
  { id: 'agentic', name: 'IA Agêntica', icon: subIcon('agentic') },
  { id: 'charts', name: 'Histórico & Gráficos', icon: subIcon('charts') },
]

function AutomationSubMenu({
  isAutomationPage,
  isCollapsed,
  onItemClick,
}: {
  isAutomationPage: boolean
  isCollapsed: boolean
  onItemClick: () => void
}) {
  const searchParams = useSearchParams()
  const activeTabParam = searchParams?.get('tab') || 'quick'

  if (!isAutomationPage) return null

  if (isCollapsed) {
    return (
      <div className="hidden lg:flex flex-col items-center gap-1 py-1">
        {mainAutomationItems.map(sub => {
          const isSubActive = activeTabParam === sub.id
          return (
            <Link
              key={sub.id}
              href={`/automacao?tab=${sub.id}`}
              onClick={onItemClick}
              title={sub.name}
              className={`p-2 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center ${
                isSubActive
                  ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs dark:bg-zinc-800 dark:text-blue-400 dark:border-zinc-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              {sub.icon}
            </Link>
          )
        })}
      </div>
    )
  }

  return (
    <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-slate-200 dark:border-zinc-800 ml-3 my-1">
      {/* Sub-menu Principal (Ambiente de Automação) */}
      {mainAutomationItems.map(sub => {
        const isSubActive = activeTabParam === sub.id
        return (
          <Link
            key={sub.id}
            href={`/automacao?tab=${sub.id}`}
            onClick={onItemClick}
            className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ${
              isSubActive
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs dark:bg-zinc-800 dark:text-blue-400 dark:border-zinc-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
            }`}
          >
            <span>{sub.icon}</span>
            <span className="truncate tracking-wide">{sub.name}</span>
          </Link>
        )
      })}

      {/* Rótulo de Grupo: Ferramentas & Diagnóstico */}
      <div className="pt-2 pb-0.5 px-3 flex items-center gap-2">
        <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-slate-500 dark:text-zinc-500">
          Ferramentas Dev
        </span>
        <div className="flex-1 h-px bg-slate-200 dark:bg-zinc-800" />
      </div>

    </div>
  )
}

export default function Sidebar() {
  const pathname = usePathname()
  const { isScrolledDown } = useScroll()
  const [isOpenMobile, setIsOpenMobile] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('sidebar_collapsed') === 'true'
      } catch {
        return false
      }
    }
    return false
  })

  const [rtStatus, setRtStatus] = useState<RealtimeConnectionStatus>(realtimeClient.getStatus())
  useEffect(() => realtimeClient.subscribeStatus(setRtStatus), [])

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('sidebar_collapsed', String(next))
        }
      } catch (e) {
        console.warn('localStorage error:', e)
      }
      return next
    })
  }

  const navItems = [
    {
      name: 'Automação',
      shortName: 'Automação',
      href: '/automacao',
      hasSubItems: true,
      iconName: 'automation',
      icon: <AppIcon name="automation" size={18} />,
    },
    {
      name: 'Segurança & Câmeras',
      shortName: 'Segurança',
      href: '/seguranca',
      badge: 'AO VIVO',
      iconName: 'camera',
      icon: <AppIcon name="camera" size={18} />,
    },
    {
      name: 'Dispositivos Disponíveis',
      shortName: 'Dispositivos',
      href: '/dispositivos',
            iconName: 'devices',
      icon: <AppIcon name="devices" size={18} />,
    },
    {
      name: 'Alertas & Eventos',
      shortName: 'Alertas',
      href: '/alertas',
      iconName: 'alerts',
      icon: <AppIcon name="alerts" size={18} />,
    },
    {
      name: 'Assistente de IA',
      shortName: 'Assistente',
      href: '/assistente',
      iconName: 'voice',
      icon: <AppIcon name="voice" size={18} />,
    },
  ]

  return (
    <>
      {/* Overlay Escuro para Mobile */}
      {isOpenMobile && (
        <div
          onClick={() => setIsOpenMobile(false)}
          className="lg:hidden fixed inset-0 z-40 transition-opacity"
        />
      )}

      {/* Navegação Lateral Desktop */}
      <aside
        className={`hidden lg:flex fixed lg:static top-0 left-0 z-50 h-screen bg-gradient-to-b from-white via-slate-50/80 to-white dark:bg-none dark:bg-zinc-950 border-r border-slate-200/90 dark:border-zinc-800/90 shadow-[4px_0_24px_-4px_rgba(0,0,0,0.04)] dark:shadow-none flex-col justify-between transition-all duration-300 shrink-0 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
          isCollapsed ? 'lg:w-20 p-2.5' : 'lg:w-64 p-3.5'
        }`}
      >
        {/* Topo da Sidebar: Logo & Botão de Recolher/Expandir */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 pt-0.5">
            <Link href="/automacao?tab=quick" className="flex items-center gap-3 group shrink-0">
              <AppLogo size="sm" withGlow={true} />
              {!isCollapsed && (
                <div className="flex flex-col">
                  <span className="text-sm font-black text-slate-900 dark:text-zinc-100 tracking-tight leading-none group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition-colors">
                    smartfrank
                  </span>
                  <span className="text-[9px] font-mono font-semibold text-slate-500 dark:text-zinc-400 tracking-wider uppercase mt-0.5">
                    Casa inteligente
                  </span>
                </div>
              )}
            </Link>

            <button
              onClick={toggleCollapse}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-600 hover:text-slate-900 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-all cursor-pointer shadow-xs"
              title={isCollapsed ? 'Expandir Barra Lateral' : 'Recolher Barra Lateral'}
            >
              <AppIcon
                name="collapse"
                size={14}
                className={`transition-transform duration-300 ${isCollapsed ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          <div className="h-px w-full bg-slate-200 dark:bg-zinc-800" />

          {/* Links de Navegação */}
          <nav className="space-y-1">
            {!isCollapsed && (
              <p className="px-2.5 text-[9px] font-mono font-bold uppercase tracking-widest text-slate-500 dark:text-zinc-500 mb-1.5">
                Menu Principal
              </p>
            )}

            {navItems.map(item => {
              const isMainActive = pathname === item.href
              const isAutomationPage = pathname === '/automacao'

              return (
                <div key={item.href} className="space-y-0.5">
                  <Link
                    href={item.href === '/automacao' ? '/automacao?tab=quick' : item.href}
                    title={item.name}
                    className={`flex items-center justify-between rounded-lg text-[13px] font-medium transition-all duration-200 border ${
                      isCollapsed ? 'p-2.5 justify-center' : 'px-3 py-2'
                    } ${
                      isMainActive
                        ? 'bg-blue-50 text-blue-700 border-blue-200 shadow-xs dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 border-transparent dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div
                      className={`flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-2.5'}`}
                    >
                      <span
                        className={
                          isMainActive
                            ? 'text-blue-600 dark:text-blue-300 shrink-0'
                            : 'text-slate-500 dark:text-zinc-400 shrink-0'
                        }
                      >
                        {item.icon}
                      </span>
                      {!isCollapsed && (
                        <span className="truncate whitespace-nowrap">{item.name}</span>
                      )}
                    </div>

                    {!isCollapsed && item.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-lg text-[8px] font-mono font-black shrink-0 whitespace-nowrap ml-1 ${
                          isMainActive
                            ? 'bg-blue-500/20 text-blue-600'
                            : 'bg-transparent text-zinc-400 border border-zinc-700'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>

                  {/* Sub-Abas de Automação */}
                  {item.hasSubItems && (
                    <Suspense fallback={null}>
                      <AutomationSubMenu
                        isAutomationPage={isAutomationPage}
                        isCollapsed={isCollapsed}
                        onItemClick={() => setIsOpenMobile(false)}
                      />
                    </Suspense>
                  )}
                </div>
              )
            })}
          </nav>
        </div>

        {/* Rodapé: conexão em tempo real com o backend */}
        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <div
            className={`rounded-lg bg-slate-50 border border-slate-200 dark:bg-zinc-900 dark:border-zinc-800 flex items-center gap-2 ${
              isCollapsed ? 'p-2 justify-center' : 'p-2.5'
            }`}
            title={`Tempo real: ${STATUS_LABEL[rtStatus]}`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[rtStatus]}`} />
            {!isCollapsed && (
              <div className="truncate">
                <p className="text-[10px] font-bold text-slate-800 dark:text-zinc-200 truncate">Backend smartfrank</p>
                <p className="text-[8.5px] font-mono text-slate-500 dark:text-zinc-400 truncate">{STATUS_LABEL[rtStatus]}</p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Barra de Navegação Inferior com Efeito Liquid Glass Suave */}
      <nav
        className={`lg:hidden fixed z-50 rounded-full backdrop-blur-xl flex items-center justify-between select-none transition-all duration-300 ease-out bottom-[max(env(safe-area-inset-bottom,0px),0.25rem)] origin-bottom bg-gradient-to-b from-zinc-700/40 to-zinc-800/50 border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.35)] ${
          isScrolledDown
            ? 'left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-auto sm:min-w-[360px] px-2 py-1.5'
            : 'left-2 right-2 sm:left-4 sm:right-4 px-1 sm:px-2.5 py-1.5'
        }`}
      >
        {navItems.map(item => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href === '/automacao' ? '/automacao?tab=quick' : item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex-1 min-w-0 flex flex-col items-center justify-center transition-all duration-200 cursor-pointer active:scale-95 ${
                isScrolledDown ? 'py-1' : 'py-0.5 px-0.5 gap-0.5'
              }`}
            >
              <span
                className={`flex items-center justify-center rounded-full transition-all duration-200 ${
                  isScrolledDown ? 'h-9 w-10 sm:w-12' : 'h-8 w-9 sm:w-11'
                } ${
                  isActive
                    ? 'bg-white/15 text-white shadow-sm border border-white/15 backdrop-blur-sm'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <AppIcon
                  name={item.iconName}
                  size={isScrolledDown ? 22 : 20}
                  className={`transition-colors duration-200 ${
                    isActive ? 'text-white' : 'text-zinc-300'
                  }`}
                />
              </span>

              <span
                className={`tracking-tight truncate max-w-full text-center transition-all duration-200 ${
                  isScrolledDown
                    ? 'max-h-0 opacity-0 overflow-hidden text-[0px] mt-0'
                    : `max-h-4 opacity-100 text-[9px] sm:text-[10px] mt-0.5 ${
                        isActive
                          ? 'text-white font-bold drop-shadow-sm'
                          : 'text-zinc-300 font-medium'
                      }`
                }`}
              >
                {item.shortName}
              </span>
            </Link>
          )
        })}
      </nav>
    </>
  )
}

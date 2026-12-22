'use client'

import NotificationCenter from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { useAuth } from '@/context/AuthContext'
import { useScroll } from '@/context/ScrollContext'
import { useTheme } from '@/context/ThemeContext'
import { realtimeClient } from '@/services/realtimeClient'
import { usePathname, useSearchParams } from 'next/navigation'
import { ReactNode, useEffect, useState } from 'react'

interface PageInfo {
  title: string
  subtitle: string
  icon: ReactNode
}

const PAGE_INFO_MAP: Record<string, PageInfo> = {
  '/': {
    title: 'Visão Geral & Dashboard',
    subtitle: 'Central de automação, câmeras e inteligência artificial',
    icon: <AppIcon name="home" size={20} className="text-blue-400" />,
  },
  '/automacao': {
    title: 'Painel de Automação',
    subtitle: 'Controle dos dispositivos, IA agêntica e histórico em tempo real',
    icon: <AppIcon name="automation" size={20} className="text-blue-400" />,
  },
  '/seguranca': {
    title: 'Central de Segurança & Câmeras',
    subtitle: 'Câmeras ao vivo, reconhecimento facial e alertas de presença',
    icon: <AppIcon name="security" size={20} className="text-blue-400" />,
  },
  '/dispositivos': {
    title: 'Dispositivos & Drivers',
    subtitle: 'Cadastro, descoberta e controle de dispositivos por driver',
    icon: <AppIcon name="devices" size={20} className="text-blue-400" />,
  },
  '/alertas': {
    title: 'Central de Alertas & Notificações',
    subtitle: 'Histórico completo de eventos, disparos e logs de segurança',
    icon: <AppIcon name="alerts" size={20} className="text-amber-400" />,
  },
  '/assistente': {
    title: 'Assistente de IA',
    subtitle: 'Comandos de voz inteligentes e processamento de linguagem natural',
    icon: <AppIcon name="voice" size={20} className="text-blue-400" />,
  },
}

export default function TopHeader() {
  const pathname = usePathname() || '/'
  const searchParams = useSearchParams()
  const tabParam = searchParams?.get('tab')
  const { user, logout } = useAuth()
  const { isScrolledDown } = useScroll()
  const { theme, toggleTheme } = useTheme()

  const [isOnline, setIsOnline] = useState<boolean>(true)

  // Determinar ícone e títulos dinâmicos
  const defaultInfo: PageInfo = PAGE_INFO_MAP[pathname] || {
    title: 'smartfrank',
    subtitle: 'Painel de controle e monitoramento inteligente',
    icon: <AppIcon name="automation" size={20} className="text-blue-500 dark:text-blue-400" />,
  }

  // Se estiver na automação, personaliza o subtítulo com a aba ativa se disponível
  let subtitle = defaultInfo.subtitle
  if (pathname === '/automacao') {
    if (tabParam === 'quick' || !tabParam)
      subtitle = 'Controle rápido dos dispositivos e instruções para a IA'
    else if (tabParam === 'agentic')
      subtitle = 'Agente autônomo com relatórios via Telegram e inteligência Gemini'
    else if (tabParam === 'charts') subtitle = 'Histórico de estados dos dispositivos'
  }

  // Status da conexão em tempo real (SSE) com o backend
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com o cliente SSE
    setIsOnline(realtimeClient.getStatus() !== 'disconnected')
    return realtimeClient.subscribeStatus(status => setIsOnline(status !== 'disconnected'))
  }, [])

  return (
    <header
      className={`fixed shadow-xs lg:static top-0 left-0 right-0 z-50 isolate shrink-0 w-full h-15 lg:h-auto bg-white/95 dark:bg-[#09090b] backdrop-blur-md lg:backdrop-blur-none border-b border-slate-200 dark:border-zinc-800 px-2.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 pt-[env(safe-area-inset-top,0px)] lg:pt-2.5 pb-1.5 lg:pb-2.5 transition-all duration-300 ease-out will-change-transform ${
        isScrolledDown
          ? '-translate-y-full pointer-events-none lg:translate-y-0 lg:pointer-events-auto'
          : 'translate-y-0 pointer-events-auto'
      }`}
    >
      {/* Título & Ícone Dinâmico da Página */}
      <div className="flex items-center py-1 gap-3 min-w-0">
        <div className="p-1.5 sm:p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shrink-0">
          {defaultInfo.icon}
        </div>
        <div className="min-w-0 max-w-[180px] xs:max-w-[200px] sm:max-w-none">
          <h1 className="text-xs sm:text-base font-extrabold text-black dark:text-white tracking-wide leading-tight truncate">
            {defaultInfo.title}
          </h1>
          <p className="text-[9px] sm:text-[10px] font-mono font-bold text-zinc-800 dark:text-zinc-400 truncate">{subtitle}</p>
        </div>
      </div>

      {/* Status Dot, Notificações, Tema & Perfil */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 ml-auto sm:ml-0">
        {/* Status da conexão com o backend */}
        <div
          title={`Backend: ${isOnline ? 'conectado' : 'desconectado'}`}
          className="flex items-center justify-center p-1 rounded-lg shrink-0"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full transition-all ${
              isOnline
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : 'bg-rose-500 shadow-[0_0_6px_#f43f5e]'
            }`}
          />
        </div>

        {/* Central de Notificações com Sininho */}
        <NotificationCenter />

        {/* Toggle com Sol e Lua lado a lado */}
        <button
          type="button"
          onClick={toggleTheme}
          role="switch"
          aria-checked={theme === 'dark'}
          title={theme === 'dark' ? 'Tema Escuro ativo (Clique para Mudar para Claro)' : 'Tema Claro ativo (Clique para Mudar para Escuro)'}
          aria-label={theme === 'dark' ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
          className="relative flex items-center p-0.5 w-14 h-7 rounded-full bg-slate-200 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 cursor-pointer transition-colors shadow-inner select-none active:scale-95"
        >
          {/* Knob deslizante com sombra */}
          <span
            className={`absolute top-0.5 bottom-0.5 w-6 rounded-full bg-white dark:bg-zinc-950 shadow-md transition-transform duration-200 ease-out flex items-center justify-center ${
              theme === 'dark' ? 'translate-x-7' : 'translate-x-0.5'
            }`}
          />

          {/* Lado Esquerdo: Sol (Modo Claro) */}
          <span
            className={`relative z-10 w-1/2 flex items-center justify-center transition-colors duration-200 ${
              theme === 'light' ? 'text-amber-500 scale-105' : 'text-slate-400 dark:text-zinc-500 opacity-60'
            }`}
          >
            <AppIcon name="sun" size={13} />
          </span>

          {/* Lado Direito: Lua (Modo Escuro) */}
          <span
            className={`relative z-10 w-1/2 flex items-center justify-center transition-colors duration-200 ${
              theme === 'dark' ? 'text-cyan-400 scale-105' : 'text-slate-400 dark:text-zinc-500 opacity-60'
            }`}
          >
            <AppIcon name="moon" size={13} />
          </span>
        </button>

        {/* Perfil do Usuário & Logout Compactos */}
        {user && (
          <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-200 dark:border-zinc-800 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-2 py-0.5">
              <div className="w-5 h-5 rounded-full bg-blue-700 dark:bg-blue-800 border border-blue-500/30 flex items-center justify-center text-white text-[10px] font-bold shadow-sm">
                {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
              </div>
              <div className="text-left">
                <p className="text-[10px] font-bold text-black dark:text-zinc-100 leading-tight">{user.name}</p>
              </div>
            </div>

            <button
              onClick={logout}
              title="Encerrar sessão (Logout)"
              className="p-1 sm:px-2 sm:py-0.5 bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg text-[10px] font-medium transition-all flex items-center gap-1 cursor-pointer"
            >
              <AppIcon name="logout" size={14} />
              <span className="hidden sm:inline font-semibold">Sair</span>
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

import AuthGuard from '@/components/AuthGuard'
import { GlobalTopFloatingToast } from '@/components/NotificationCenter'
import Sidebar from '@/components/Sidebar'
import TopHeader from '@/components/TopHeader'
import { AuthProvider } from '@/context/AuthContext'
import { ScrollProvider } from '@/context/ScrollContext'
import { ThemeProvider } from '@/context/ThemeContext'
import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: 'smartfrank',
  description: 'Framework de dispositivos inteligentes com assistente de IA via MCP',
  icons: {
    icon: '/icon.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'smartfrank',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#09090b',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className="h-full antialiased dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('iot-theme');var d=document.documentElement;if(t==='light'){d.classList.remove('dark');d.classList.add('light');d.style.colorScheme='light';}else{d.classList.add('dark');d.classList.remove('light');d.style.colorScheme='dark';}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="h-full w-full overflow-hidden bg-slate-60 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 selection:bg-blue-600 selection:text-white dark:selection:bg-cyan-500 dark:selection:text-zinc-950 font-sans transition-colors duration-300" suppressHydrationWarning>
        <AuthProvider>
          <AuthGuard>
            <ThemeProvider>
              <ScrollProvider>
                <GlobalTopFloatingToast />
                <div className="flex h-[100dvh] w-screen overflow-hidden bg-slate-50 dark:bg-zinc-950">
                  {/* Navegação Lateral Fixa */}
                  <Sidebar />

                  {/* Conteúdo Principal Ocupando 100% da Tela */}
                  <main className="flex-1 h-[100dvh] min-h-0 flex flex-col min-w-0 bg-transparent text-zinc-900 dark:text-zinc-100 transition-colors duration-300 overflow-hidden relative">
                    {/* Barra de proteção sólida da Status Bar no Mobile - Elimina qualquer blur translúcido do iOS no topo */}
                    <div className="lg:hidden fixed top-0 left-0 right-0 h-[env(safe-area-inset-top,0px)] bg-slate-100 dark:bg-[#09090b] z-[60] pointer-events-none" />

                    <Suspense fallback={null}>
                      <TopHeader />
                    </Suspense>
                    <div
                      id="main-scroll-container"
                      className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden flex flex-col bg-transparent relative pt-[calc(3.25rem+env(safe-area-inset-top,0px))] lg:pt-0 pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0"
                    >
                      {children}
                    </div>
                  </main>
                </div>
              </ScrollProvider>
            </ThemeProvider>
          </AuthGuard>
        </AuthProvider>
      </body>
    </html>
  )
}

'use client'

import AppIcon from '@/components/ui/AppIcon'
import { useAuth } from '@/context/AuthContext'
import { ReactNode } from 'react'
import AuthScreen from './AuthScreen'

interface AuthGuardProps {
  children: ReactNode
}

export default function AuthGuard({ children }: AuthGuardProps) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 text-zinc-100">
        <div className="relative flex items-center justify-center mb-4">
          <div className="w-16 h-16 rounded-full border-2 border-cyan-500/20 border-t-cyan-400 animate-spin" />
          <div className="absolute w-8 h-8 rounded-full bg-cyan-500/20 blur-md animate-pulse" />
          <span className="absolute text-xl">
            <AppIcon name="security" size={14} />
          </span>
        </div>
        <p className="text-xs font-medium text-zinc-400 animate-pulse tracking-wide">
          Verificando credenciais e segurança...
        </p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <AuthScreen />
  }

  return <>{children}</>
}

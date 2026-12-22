'use client'

import AppLogo from '@/components/AppLogo'
import AppIcon from '@/components/ui/AppIcon'
import { useAuth } from '@/context/AuthContext'
import React, { useState } from 'react'

interface AuthScreenProps {
  onSuccess?: () => void
}

export default function AuthScreen({ onSuccess }: AuthScreenProps) {
  const { login } = useAuth()

  // Estados do formulário de Login
  const [loginIdentifier, setLoginIdentifier] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)

  // Estados de feedback
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)

    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMsg('Por favor, informe seu usuário e a senha.')
      return
    }

    setLoading(true)
    const result = await login(loginIdentifier.trim(), loginPassword)
    setLoading(false)

    if (result.success) {
      setSuccessMsg('Login realizado com sucesso! Carregando painel...')
      if (onSuccess) onSuccess()
    } else {
      setErrorMsg(result.error || 'Credenciais inválidas.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-zinc-950/95 backdrop-blur-2xl">
      <div className="relative w-full max-w-md my-auto bg-zinc-900 border border-zinc-800 rounded-lg p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        {/* Cabeçalho do Card */}
        <div className="text-center mb-6 flex flex-col items-center">
          <AppLogo size="lg" className="mb-4" />
          <h1 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-200 to-cyan-400 bg-clip-text text-transparent">
            smartfrank
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Acesso administrativo à sua casa inteligente
          </p>
        </div>

        {/* Mensagens de Alerta / Erro / Sucesso */}
        {errorMsg && (
          <div className="mb-4 p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/60 text-rose-300 text-xs flex items-center gap-2.5 animate-fadeIn">
            <span className="text-base shrink-0">
              <AppIcon name="warning" size={14} />
            </span>
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/60 text-emerald-300 text-xs flex items-center gap-2.5 animate-fadeIn">
            <span className="text-base shrink-0">
              <AppIcon name="checkCircle" size={14} />
            </span>
            <span>{successMsg}</span>
          </div>
        )}

        {/* Formulário: LOGIN */}
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Usuário Administrador
            </label>
            <div className="relative">
              <input
                type="text"
                value={loginIdentifier}
                onChange={e => setLoginIdentifier(e.target.value)}
                placeholder="Ex: admin"
                className="w-full pl-10 pr-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
                required
                autoComplete="username"
              />
              <span className="absolute left-3.5 top-3 text-zinc-500 text-sm">
                <AppIcon name="user" size={14} />
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Senha de Acesso
            </label>
            <div className="relative">
              <input
                type={showLoginPassword ? 'text' : 'password'}
                value={loginPassword}
                onChange={e => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
                required
                autoComplete="current-password"
              />
              <span className="absolute left-3.5 top-3 text-zinc-500 text-sm">
                <AppIcon name="lock" size={14} />
              </span>
              <button
                type="button"
                onClick={() => setShowLoginPassword(!showLoginPassword)}
                className="absolute right-3.5 top-3 text-zinc-400 hover:text-zinc-200 text-xs focus:outline-none cursor-pointer"
                title={showLoginPassword ? 'Ocultar senha' : 'Ver senha'}
              >
                {showLoginPassword ? (
                  <AppIcon name="eye" size={16} />
                ) : (
                  <AppIcon name="eye" size={16} />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 mt-3 bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded-lg text-sm shadow-lg shadow-cyan-600/25 transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Autenticando...</span>
              </>
            ) : (
              <>
                <span>Entrar no Painel</span>
                <span>➔</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}

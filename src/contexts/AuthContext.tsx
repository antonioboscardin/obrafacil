import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { loadProfile, type AccountType, type Profile } from '../lib/obrafacil'
import { supabase } from '../lib/supabase'

export interface SignUpInput {
  nome: string
  telefone: string
  estado: string
  cidade: string
  tipo: AccountType
  email: string
  password: string
  categorias?: string[]
  descricao?: string
}

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  profileError: string | null
  passwordRecovery: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (input: SignUpInput) => Promise<boolean>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  completePasswordRecovery: () => void
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [passwordRecovery, setPasswordRecovery] = useState(false)

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setProfileError(error.message)
      setSession(data.session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      setProfileError(null)
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (!nextSession) {
        setProfile(null)
        setProfileError(null)
      }
      setLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!session?.user) {
      setProfile(null)
      return
    }

    setProfileError(null)
    try {
      let nextProfile = await loadProfile(session.user.id)
      const metadata = session.user.user_metadata
      if (!nextProfile && (metadata.tipo === 'cliente' || metadata.tipo === 'profissional')) {
        const { error } = await supabase
          .from('profiles')
          .insert({
            id: session.user.id,
            tipo: metadata.tipo,
            nome: metadata.nome ?? null,
            telefone: metadata.telefone ?? null,
            estado: metadata.estado ?? null,
            cidade: metadata.cidade ?? '',
          })

        if (error && error.code !== '23505') throw error
        nextProfile = await loadProfile(session.user.id)
      }
      if (!nextProfile) {
        setProfileError('Não encontramos um perfil associado a esta conta.')
      }
      setProfile(nextProfile)
    } catch (error) {
      setProfile(null)
      setProfileError(error instanceof Error ? error.message : 'Não foi possível carregar seu perfil.')
    }
  }, [session])

  useEffect(() => {
    if (!session?.user.id) {
      setProfile(null)
      return
    }
    void refreshProfile()
  }, [session?.user.id, refreshProfile])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          nome: input.nome,
          telefone: input.telefone,
          estado: input.estado,
          cidade: input.cidade,
          tipo: input.tipo,
          categoria: input.categorias?.[0],
          categorias: input.categorias ?? [],
          descricao: input.descricao,
        },
      },
    })
    if (error) throw error
    return Boolean(data.session)
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/`,
    })
    if (error) throw error
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }, [])

  const completePasswordRecovery = useCallback(() => setPasswordRecovery(false), [])

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    session,
    profile,
    loading,
    profileError,
    passwordRecovery,
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
    completePasswordRecovery,
    signOut,
    refreshProfile,
  }), [session, profile, loading, profileError, passwordRecovery, signIn, signUp, requestPasswordReset, updatePassword, completePasswordRecovery, signOut, refreshProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth precisa ser usado dentro de AuthProvider.')
  return value
}

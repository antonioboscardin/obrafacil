import { useState, type FormEvent } from 'react'
import { ArrowLeft, BriefcaseBusiness, House, LoaderCircle, LockKeyhole, Mail, UserPlus } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import type { AccountType, ServiceCategory } from '../../lib/obrafacil'
import { useServiceCategories } from '../../contexts/ServiceCategoriesContext'
import BrazilLocationFields from '../BrazilLocationFields'

function friendlyAuthError(message: string) {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.'
  if (/user already registered/i.test(message)) return 'Este e-mail já está cadastrado. Entre na sua conta.'
  if (/email not confirmed/i.test(message)) return 'Confirme seu e-mail antes de entrar.'
  return message
}

export default function AuthScreen({
  role,
  initialMode = 'signup',
  onBack,
}: {
  role: AccountType | null
  initialMode?: 'login' | 'signup'
  onBack: () => void
}) {
  const { signIn, signUp, requestPasswordReset } = useAuth()
  const { categories, error: categoryError } = useServiceCategories()
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [selectedRole, setSelectedRole] = useState<AccountType>(role ?? 'cliente')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [state, setState] = useState('')
  const [city, setCity] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<ServiceCategory[]>(['encanador'])
  const [description, setDescription] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState(false)
  const [resetMode, setResetMode] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setConfirmation(false)
    setResetSent(false)

    try {
      if (resetMode) {
        await requestPasswordReset(email.trim())
        setResetSent(true)
      } else if (mode === 'login') {
        await signIn(email.trim(), password)
      } else {
        if (selectedRole === 'profissional' && selectedCategories.length === 0) {
          setError('Escolha pelo menos uma especialidade profissional.')
          return
        }
        const hasSession = await signUp({
          nome: name.trim(),
          telefone: phone.trim(),
          estado: state,
          cidade: city.trim(),
          tipo: selectedRole,
          email: email.trim(),
          password,
          ...(selectedRole === 'profissional' ? { categorias: selectedCategories, descricao: description.trim() } : {}),
        })
        if (!hasSession) setConfirmation(true)
      }
    } catch (submitError) {
      setError(friendlyAuthError(submitError instanceof Error ? submitError.message : 'Não foi possível concluir.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-surface px-5 py-6 text-ink">
      <div className="mx-auto max-w-xl">
        <button onClick={onBack} className="touch-button mb-7 rounded-xl border border-white/10 bg-white/5 p-2.5 text-ink-2 hover:text-white" aria-label="Voltar">
          <ArrowLeft size={18} />
        </button>

        <section className="rounded-3xl border border-white/10 bg-surface-2 p-5 shadow-2xl shadow-black/20 sm:p-8">
          <span className="icon-box bg-brand/15 text-brand">
            {selectedRole === 'cliente' ? <House size={21} /> : <BriefcaseBusiness size={21} />}
          </span>
          <h1 className="mt-5 font-sora text-2xl font-bold">
            {confirmation ? 'Confira seu e-mail' : resetSent ? 'Verifique sua caixa de entrada' : resetMode ? 'Recuperar senha' : mode === 'login' ? 'Bem-vindo de volta' : 'Crie sua conta'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-ink-2">
            {confirmation
              ? 'Enviamos um link de confirmação para o endereço informado. Depois de confirmar, volte e entre na sua conta.'
              : resetSent
                ? 'Se esse e-mail estiver cadastrado, você receberá um link para criar uma nova senha.'
                : resetMode
                  ? 'Informe o e-mail da sua conta. Enviaremos um link seguro para redefinir sua senha.'
              : mode === 'login'
                ? 'Entre para acompanhar pedidos e conversar com profissionais.'
                : 'Use seus dados para começar a usar o ObraFácil.'}
          </p>

          {!confirmation && !resetSent && (
            <>
              {!resetMode && <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-black/20 p-1">
                <button type="button" onClick={() => { setMode('signup'); setError(null) }} className={`choice-button justify-center ${mode === 'signup' ? 'selected' : ''}`}>
                  <UserPlus size={16} /> Criar conta
                </button>
                <button type="button" onClick={() => { setMode('login'); setError(null) }} className={`choice-button justify-center ${mode === 'login' ? 'selected' : ''}`}>
                  <LockKeyhole size={16} /> Entrar
                </button>
              </div>}

              {!resetMode && mode === 'signup' && !role && (
                <div className="mt-6">
                  <p className="field-label">Quero usar o ObraFácil como</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setSelectedRole('cliente')} className={`choice-button justify-center ${selectedRole === 'cliente' ? 'selected' : ''}`}><House size={16} /> Cliente</button>
                    <button type="button" onClick={() => setSelectedRole('profissional')} className={`choice-button justify-center ${selectedRole === 'profissional' ? 'selected' : ''}`}><BriefcaseBusiness size={16} /> Profissional</button>
                  </div>
                </div>
              )}

              <form onSubmit={submit} className="mt-6 space-y-4">
                {!resetMode && mode === 'signup' && (
                  <>
                    <label className="block">
                      <span className="field-label">Nome completo</span>
                      <input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="form-control mt-2" placeholder="Seu nome" />
                    </label>
                    <label className="block">
                      <span className="field-label">Telefone</span>
                      <input required autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="form-control mt-2" placeholder="(11) 99999-9999" />
                    </label>
                    <BrazilLocationFields prefix="signup" state={state} city={city} onStateChange={(nextState) => { setState(nextState); setCity('') }} onCityChange={setCity} />
                    {selectedRole === 'profissional' && categoryError && <p role="status" className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">{categoryError} Execute `supabase-categorias-migration.sql` para liberar o catálogo completo.</p>}
                    {selectedRole === 'profissional' && (
                      <>
                        <fieldset className="block">
                          <legend className="field-label">Suas especialidades <span className="font-normal text-ink-3">(escolha até 10)</span></legend>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {categories.map((item) => {
                              const selected = selectedCategories.includes(item.slug)
                              return <label key={item.slug} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${selected ? 'border-brand/50 bg-brand/10' : 'border-white/10 bg-white/[0.03]'}`}>
                                <input type="checkbox" checked={selected} disabled={!selected && selectedCategories.length >= 10} onChange={(event) => setSelectedCategories((current) => event.target.checked ? [...current, item.slug] : current.filter((slug) => slug !== item.slug))} className="mt-0.5 accent-orange-500" />
                                <span><strong className="block">{item.nome}</strong><small className="mt-1 block text-xs leading-5 text-ink-3">{item.descricao}</small></span>
                              </label>
                            })}
                          </div>
                          {selectedCategories.length === 0 && <small className="mt-2 block text-amber-200">Selecione pelo menos uma especialidade.</small>}
                        </fieldset>
                        <label className="block">
                          <span className="field-label">Apresentação <span className="font-normal text-ink-3">(opcional)</span></span>
                          <textarea value={description} onChange={(event) => setDescription(event.target.value)} className="form-control mt-2 min-h-24 resize-y" placeholder="Conte um pouco sobre sua experiência." />
                        </label>
                      </>
                    )}
                  </>
                )}

                <label className="block">
                  <span className="field-label">E-mail</span>
                  <span className="relative mt-2 block"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" size={17} /><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="form-control pl-10" placeholder="voce@exemplo.com" /></span>
                </label>
                {!resetMode && <label className="block">
                  <span className="field-label">Senha</span>
                  <input required type="password" minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} className="form-control mt-2" placeholder="Pelo menos 6 caracteres" />
                </label>}

                {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
                <button disabled={busy} className="primary-button w-full disabled:cursor-wait disabled:opacity-70" type="submit">
                  {busy ? <><LoaderCircle className="animate-spin" size={17} /> Aguarde...</> : resetMode ? 'Enviar link de recuperação' : mode === 'login' ? 'Entrar' : 'Criar conta'}
                </button>
              </form>
              {mode === 'login' && !resetMode && <button type="button" onClick={() => { setResetMode(true); setError(null) }} className="mt-4 w-full text-center text-sm font-semibold text-brand hover:text-orange-200">Esqueci minha senha</button>}
              {resetMode && <button type="button" onClick={() => { setResetMode(false); setResetSent(false); setError(null) }} className="mt-4 w-full text-center text-sm font-semibold text-ink-2 hover:text-white">Voltar para entrar</button>}
            </>
          )}

          {(confirmation || resetSent) && <button onClick={() => { setResetMode(false); setResetSent(false); setConfirmation(false); setMode('login'); setError(null) }} className="primary-button mt-7 w-full">Voltar para entrar</button>}
          <p className="mt-5 text-center text-xs leading-5 text-ink-3">Ao continuar, você concorda em usar o ObraFácil de forma responsável. Pagamentos ainda não são processados pelo app.</p>
        </section>
      </div>
    </main>
  )
}

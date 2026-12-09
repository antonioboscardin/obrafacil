import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  CircleDollarSign,
  Download,
  Flag,
  Clock3,
  CreditCard,
  FileText,
  Hammer,
  House,
  LifeBuoy,
  MapPin,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Square,
  Star,
  X,
  ToggleLeft,
  ToggleRight,
  UserRoundCheck,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import AuthScreen from '../components/auth/AuthScreen'
import AppControls from '../components/AppControls'
import BrazilLocationFields from '../components/BrazilLocationFields'
import ConfirmActionDialog from '../components/ConfirmActionDialog'
import CostSimulator from '../components/CostSimulator'
import { useAuth } from '../contexts/AuthContext'
import {
  acceptQuote,
  abrirChamadoSuporte,
  cancelarChamadoSuporte,
  cancelClientRequest,
  createQuote,
  createRequest,
  createChatAttachmentUrl,
  criarAvaliacao,
  enviarDenuncia,
  getClientConfirmationCode,
  getMyReviewForService,
  getLatestSupportCase,
  listCompletedProfessionalIds,
  listClientFavoriteProfessionalIds,
  listClientRequests,
  listConversationRequests,
  listNotifications,
  listMessages,
  listRequestPhotos,
  listOpenRequests,
  listProfessionals,
  listProfessionalServices,
  listProfessionalQuoteStats,
  listProfessionalServiceAreas,
  listQuotes,
  loadServiceForRequest,
  loadOwnProfessional,
  requestServiceConfirmation,
  sendMessage,
  markAllNotificationsRead,
  markNotificationRead,
  setProfessionalAvailability,
  setFavoriteProfessional,
  saveProfessionalServiceAreas,
  startService,
  uploadRequestPhotos,
  updateProfileDetails,
  updateProfessionalDetails,
  validarPinConclusao,
  validateRequestPhotos,
  validateChatAttachment,
  type AccountType,
  type AppNotification,
  type ConversationRequest,
  type Professional as DbProfessional,
  type Profile,
  type ProfessionalServiceArea,
  type Quote as DbQuote,
  type ServiceCategory,
  type ServiceRecord,
  type ServiceRequest as DbRequest,
  type RequestMessage,
  type SupportCase,
} from '../lib/obrafacil'
import { brazilianStates, formatBrazilLocation } from '../lib/brasil'
import { categoryIconKey, categoryLabel, type ServiceCategoryOption } from '../lib/service-categories'
import { useServiceCategories } from '../contexts/ServiceCategoriesContext'
import { supabase } from '../lib/supabase'
import '../App.css'

type Screen = 'welcome' | 'auth' | 'customer' | 'request' | 'quotes' | 'service' | 'messages' | 'notifications' | 'profile'
type Category = { value: ServiceCategory; name: string; description: string; icon: LucideIcon; iconClass: string }
const categoryIconClasses = {
  electric: { icon: Zap, className: 'bg-amber-500/15 text-amber-300' },
  construction: { icon: Hammer, className: 'bg-orange-500/15 text-orange-300' },
  tools: { icon: Wrench, className: 'bg-sky-500/15 text-sky-300' },
}

function buildCategoryCards(options: ServiceCategoryOption[]): Category[] {
  return options.map((item) => {
    const visual = categoryIconClasses[categoryIconKey(item) as keyof typeof categoryIconClasses]
    return { value: item.slug, name: item.nome, description: item.descricao, icon: visual.icon, iconClass: visual.className }
  })
}

function Brand() {
  return <span className="font-sora text-lg font-extrabold tracking-tight">Obra<span className="text-brand">Fácil</span></span>
}

function Pill({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'green' | 'orange' }) {
  const colors = { neutral: 'border-white/10 bg-white/5 text-ink-2', green: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300', orange: 'border-brand/30 bg-brand/10 text-orange-200' }
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${colors[tone]}`}>{children}</span>
}

function AppHeader({ onBack, onNotifications, label }: { onBack?: () => void; onNotifications?: () => void; label?: string }) {
  return <header className="flex items-center justify-between px-5 pb-4 pt-5 sm:px-8"><div className="flex items-center gap-3">{onBack ? <button onClick={onBack} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2.5 text-ink-2 hover:text-white" aria-label="Voltar"><ArrowLeft size={18} /></button> : <Brand />}{label && <span className="font-sora text-sm font-semibold text-ink">{label}</span>}</div><div className="flex items-center gap-2"><AppControls /><button onClick={onNotifications} disabled={!onNotifications} className="touch-button relative rounded-xl border border-white/10 bg-white/5 p-2.5 text-ink-2 hover:text-brand disabled:cursor-not-allowed disabled:opacity-50" aria-label="Notificações"><Bell size={18} /></button></div></header>
}

export default function Home() {
  const { categories: categoryOptions, error: categoryError } = useServiceCategories()
  const categories = buildCategoryCards(categoryOptions)
  const { session, profile, loading: authLoading, profileError, passwordRecovery, updatePassword, completePasswordRecovery, refreshProfile, signOut } = useAuth()
  const [screen, setScreen] = useState<Screen>('welcome')
  const [authRole, setAuthRole] = useState<AccountType | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup')
  const [chosenCategory, setChosenCategory] = useState('encanador')
  const [requestSent, setRequestSent] = useState(false)
  const [requestBusy, setRequestBusy] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [requestWarning, setRequestWarning] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState(false)
  const [customerRequests, setCustomerRequests] = useState<(DbRequest & { orcamentos: { count: number }[] })[]>([])
  const [availableProfessionals, setAvailableProfessionals] = useState<DbProfessional[]>([])
  const [favoriteProfessionalIds, setFavoriteProfessionalIds] = useState<string[]>([])
  const [completedProfessionalIds, setCompletedProfessionalIds] = useState<string[]>([])
  const [professionalRequests, setProfessionalRequests] = useState<DbRequest[]>([])
  const [professionalServices, setProfessionalServices] = useState<(ServiceRecord & { orcamentos: Pick<DbQuote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]>([])
  const [professionalQuoteStats, setProfessionalQuoteStats] = useState({ enviados: 0, aceitos: 0 })
  const [ownProfessional, setOwnProfessional] = useState<DbProfessional | null>(null)
  const [preferredProfessional, setPreferredProfessional] = useState<DbProfessional | null>(null)
  const [currentRequest, setCurrentRequest] = useState<DbRequest | null>(null)
  const [currentQuotes, setCurrentQuotes] = useState<DbQuote[]>([])
  const [selectedDbQuote, setSelectedDbQuote] = useState<DbQuote | null>(null)
  const [currentService, setCurrentService] = useState<ServiceRecord | null>(null)
  const [dashboardLoading, setDashboardLoading] = useState(false)
  const [dashboardError, setDashboardError] = useState<string | null>(null)

  const refreshDashboardData = useCallback(async () => {
    if (!session || !profile) return
    setDashboardLoading(true)
    setDashboardError(null)
    try {
      if (profile.tipo === 'cliente') {
        const [requests, serviceProviders, favoriteIds] = await Promise.all([
          listClientRequests(session.user.id),
          listProfessionals(),
          listClientFavoriteProfessionalIds(session.user.id),
        ])
        const eligibleProfessionalIds = await listCompletedProfessionalIds(
          requests.filter((request) => request.status === 'concluido').map((request) => request.id),
        )
        setCustomerRequests(requests)
        setAvailableProfessionals(serviceProviders)
        setFavoriteProfessionalIds(favoriteIds)
        setCompletedProfessionalIds(eligibleProfessionalIds)
      } else {
        const professional = await loadOwnProfessional(session.user.id)
        const hasLocation = Boolean(profile.estado && profile.cidade)
        const [requests, services, quoteStats] = await Promise.all([
          professional?.categoria
            ? listOpenRequests(professional.categorias ?? [professional.categoria], hasLocation ? profile.estado : null, hasLocation ? profile.cidade : null, professional.id)
            : Promise.resolve([] as DbRequest[]),
          professional
            ? listProfessionalServices(professional.id)
            : Promise.resolve([] as (ServiceRecord & { orcamentos: Pick<DbQuote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]),
          professional
            ? listProfessionalQuoteStats(professional.id)
            : Promise.resolve({ enviados: 0, aceitos: 0 }),
        ])
        setProfessionalRequests(requests)
        setOwnProfessional(professional)
        setProfessionalServices(services)
        setProfessionalQuoteStats(quoteStats)
        setIsOnline(professional?.disponivel ?? false)
      }
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível carregar os dados do app.')
    } finally {
      setDashboardLoading(false)
    }
  }, [session, profile])

  useEffect(() => {
    void refreshDashboardData()
  }, [refreshDashboardData])

  useEffect(() => {
    const professionalId = ownProfessional?.id
    if (profile?.tipo !== 'profissional' || !professionalId) return
    const channel = supabase
      .channel(`profissional-avaliacao-${professionalId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'profissionais',
        filter: `id=eq.${professionalId}`,
      }, (payload) => {
        const rating = Number((payload.new as { avaliacao?: number }).avaliacao ?? 5)
        setOwnProfessional((current) => current?.id === professionalId ? { ...current, avaliacao: rating } : current)
      })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [profile?.tipo, ownProfessional?.id])

  const openRequest = (category = chosenCategory, preferred: DbProfessional | null = null) => { setChosenCategory(category); setPreferredProfessional(preferred); setRequestSent(false); setRequestError(null); setRequestWarning(null); setScreen('request') }
  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!session || profile?.tipo !== 'cliente') {
      setRequestError('Entre em uma conta de cliente para enviar um pedido.')
      return
    }
    const formData = new FormData(event.currentTarget)
    const selected = categories.find((item) => item.value === formData.get('categoria'))
    const photos = formData.getAll('fotos').filter((entry): entry is File => entry instanceof File && entry.size > 0)
    if (!selected) {
      setRequestError('Escolha uma categoria válida.')
      return
    }
    if (preferredProfessional && !(preferredProfessional.categorias ?? [preferredProfessional.categoria]).includes(selected.value)) {
      setRequestError('Este profissional não oferece a categoria escolhida. Escolha uma especialidade dele ou remova o direcionamento do pedido.')
      return
    }
    try {
      validateRequestPhotos(photos)
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : 'Confira os arquivos anexados.')
      return
    }
    setRequestBusy(true)
    setRequestError(null)
    setRequestWarning(null)
    try {
      const created = await createRequest({
        clienteId: session.user.id,
        categoria: selected.value,
        descricao: String(formData.get('descricao') ?? '').trim(),
        estado: String(formData.get('estado') ?? ''),
        cidade: String(formData.get('cidade') ?? '').trim(),
        profissionalPreferidoId: preferredProfessional?.id,
        localizacao: String(formData.get('localizacao') ?? '').trim(),
        urgencia: formData.get('urgencia') === 'urgente' ? 'urgente' : 'normal',
        modoAtendimento: formData.get('modo_atendimento') === 'rapido' ? 'rapido' : 'comparar',
      })
      if (photos.length) {
        try {
          await uploadRequestPhotos(created, photos)
        } catch (error) {
          setRequestWarning(`O pedido foi salvo, mas as fotos não foram anexadas. ${error instanceof Error ? error.message : 'Tente novamente mais tarde.'}`)
        }
      }
      setCurrentRequest(created)
      setChosenCategory(selected.value)
      await refreshDashboardData()
      setRequestSent(true)
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : 'Não foi possível enviar o pedido.')
    } finally {
      setRequestBusy(false)
    }
  }

  const openRequestQuotes = async (request: DbRequest) => {
    setCurrentRequest(request)
    setCurrentQuotes([])
    setDashboardError(null)
    setDashboardLoading(true)
    try {
      setCurrentQuotes(await listQuotes(request.id))
      setScreen('quotes')
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível carregar os orçamentos.')
    } finally {
      setDashboardLoading(false)
    }
  }

  const handleAcceptQuote = async (quote: DbQuote) => {
    setDashboardError(null)
    setDashboardLoading(true)
    try {
      if (quote.status !== 'aceito') await acceptQuote(quote.id)
      setSelectedDbQuote(quote)
      const service = await loadServiceForRequest(quote.pedido_id)
      if (!service) throw new Error('O agendamento ainda não apareceu. Atualize os orçamentos e tente novamente.')
      setCurrentService(service)
      await refreshDashboardData()
      setScreen('service')
      return true
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível aceitar este orçamento.')
      return false
    } finally {
      setDashboardLoading(false)
    }
  }

  const handleCancelRequest = async (requestId: string) => {
    await cancelClientRequest(requestId)
    await refreshDashboardData()
  }

  const handleCreateQuote = async (request: DbRequest, quote: { valorHora: number; horasEstimadas: number; custoMateriais: number; custoDeslocamento: number; prazo: string; descricao: string; dataAgendamentoProposto: string | null }) => {
    if (!ownProfessional) throw new Error('Seu cadastro profissional ainda não está completo. Saia e crie a conta novamente com sua especialidade.')
    await createQuote({ pedidoId: request.id, profissionalId: ownProfessional.id, ...quote })
    await refreshDashboardData()
  }

  const handleAvailability = async () => {
    if (!ownProfessional) return
    const next = !isOnline
    try {
      await setProfessionalAvailability(ownProfessional.id, next)
      setIsOnline(next)
      setOwnProfessional({ ...ownProfessional, disponivel: next })
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível atualizar sua disponibilidade.')
    }
  }

  const handleSetFavoriteProfessional = async (professionalId: string, favorite: boolean) => {
    if (!session || profile?.tipo !== 'cliente') return false
    try {
      await setFavoriteProfessional(session.user.id, professionalId, favorite)
      setFavoriteProfessionalIds((current) => favorite
        ? [...new Set([...current, professionalId])]
        : current.filter((id) => id !== professionalId))
      return true
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível atualizar os favoritos.')
      return false
    }
  }

  const handleServiceAction = async (action: 'start' | 'request-confirmation' | 'complete', serviceId: string, code?: string) => {
    try {
      if (action === 'start') await startService(serviceId)
      if (action === 'request-confirmation') await requestServiceConfirmation(serviceId)
      if (action === 'complete' && !(await validarPinConclusao(serviceId, code ?? ''))) {
        throw new Error('Código incorreto. Confira com o cliente e tente novamente.')
      }
      await refreshDashboardData()
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível atualizar o serviço.')
      throw error
    }
  }

  const handleSaveProfile = async (input: { nome: string; telefone: string; estado: string; cidade: string; categorias?: ServiceCategory[]; descricao?: string; areasAtendimento?: ProfessionalServiceArea[] }) => {
    if (!session || !profile) throw new Error('Entre novamente para editar seu perfil.')
    if (profile.tipo === 'profissional' && (!ownProfessional || !input.categorias?.length)) {
      throw new Error('O cadastro profissional ainda não foi carregado. Atualize a página e tente novamente.')
    }
    if (profile.tipo === 'profissional' && categoryError) {
      throw new Error('Execute supabase-categorias-migration.sql no Supabase antes de alterar especialidades.')
    }

    const updatedProfile = await updateProfileDetails(session.user.id, input)
    if (profile.tipo === 'profissional' && input.categorias?.length) {
      const updatedProfessional = await updateProfessionalDetails(session.user.id, {
        categorias: input.categorias ?? [],
        descricao: input.descricao ?? '',
      })
      setOwnProfessional(updatedProfessional)
    }
    if (profile.tipo === 'profissional' && input.areasAtendimento) {
      await saveProfessionalServiceAreas(input.areasAtendimento)
    }
    await refreshProfile()
    await refreshDashboardData()
    return updatedProfile
  }

  const exitAccount = async () => {
    try {
      await signOut()
      setScreen('welcome')
      setAuthRole(null)
      setCurrentRequest(null)
      setSelectedDbQuote(null)
      setCurrentService(null)
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Não foi possível sair da conta.')
    }
  }

  if (authLoading) return <AppLoading message="Preparando o ObraFácil..." />
  if (passwordRecovery) return <PasswordRecoveryScreen onSave={updatePassword} onDone={completePasswordRecovery} />
  if (session && !profile && profileError) return <ProfileLoadError message={profileError} onRetry={() => window.location.reload()} onSignOut={exitAccount} />
  if (session && !profile) return <AppLoading message="Carregando seu perfil..." />
  if (!session && screen === 'auth') return <AuthScreen role={authRole} initialMode={authMode} onBack={() => setScreen('welcome')} />
  if (!session && screen === 'welcome') {
    return <Welcome
      onCustomer={() => { setAuthRole('cliente'); setAuthMode('signup'); setScreen('auth') }}
      onProvider={() => { setAuthRole('profissional'); setAuthMode('signup'); setScreen('auth') }}
      onLogin={() => { setAuthRole(null); setAuthMode('login'); setScreen('auth') }}
    />
  }

  if (session && profile && screen === 'request' && profile.tipo === 'cliente') return <RequestForm category={chosenCategory} sent={requestSent} busy={requestBusy} error={requestError} warning={requestWarning} state={profile.estado ?? ''} city={profile.cidade ?? ''} preferredProfessional={preferredProfessional} onBack={() => setScreen('customer')} onSubmit={submitRequest} onDone={() => { setPreferredProfessional(null); setScreen('customer'); void refreshDashboardData() }} />
  if (session && profile && screen === 'quotes' && currentRequest) return <LiveQuoteComparison request={currentRequest} quotes={currentQuotes} busy={dashboardLoading} error={dashboardError} onBack={() => setScreen('customer')} onAccept={handleAcceptQuote} onReload={() => void openRequestQuotes(currentRequest)} onMessages={() => setScreen('messages')} />
  if (session && profile && screen === 'service' && selectedDbQuote && currentRequest && currentService) return <LiveServiceTracking key={currentService.id} request={currentRequest} quote={selectedDbQuote} service={currentService} role={profile.tipo} clientId={session.user.id} onFavoriteToggle={handleSetFavoriteProfessional} onBack={() => { setScreen('customer'); if (profile.tipo === 'cliente') void refreshDashboardData() }} />
  if (session && profile && screen === 'profile') return <ProfileScreen profile={profile} professional={ownProfessional} email={session.user.email ?? ''} onBack={() => setScreen('customer')} onSignOut={exitAccount} onSave={handleSaveProfile} />
  if (session && profile && screen === 'messages') return <MessagesScreen userId={session.user.id} accountType={profile.tipo} professionalId={ownProfessional?.id} onBack={() => setScreen('customer')} />
  if (session && profile && screen === 'notifications') return <NotificationsScreen userId={session.user.id} onBack={() => setScreen('customer')} />
  if (session && profile && profile.tipo === 'cliente') return <LiveCustomerDashboard
    profile={profile}
    requests={customerRequests}
    professionals={availableProfessionals}
    favoriteProfessionalIds={favoriteProfessionalIds}
    completedProfessionalIds={completedProfessionalIds}
    loading={dashboardLoading}
    error={dashboardError}
    onRetry={() => void refreshDashboardData()}
    onNewRequest={() => openRequest()}
    onCategory={openRequest}
    onFavoriteRequest={(professional) => openRequest(professional.categoria, professional)}
    onToggleFavorite={handleSetFavoriteProfessional}
    onOpenQuotes={(request) => void openRequestQuotes(request)}
    onCancelRequest={handleCancelRequest}
    onProfile={() => setScreen('profile')}
    onMessages={() => setScreen('messages')}
    onNotifications={() => setScreen('notifications')}
    onSignOut={exitAccount}
  />
  if (session && profile && profile.tipo === 'profissional') return <LiveProviderDashboard
    profile={profile}
    professional={ownProfessional}
    requests={professionalRequests}
    services={professionalServices}
    quoteStats={professionalQuoteStats}
    online={isOnline}
    loading={dashboardLoading}
    error={dashboardError}
    onRetry={() => void refreshDashboardData()}
    onToggleAvailability={() => void handleAvailability()}
    onCreateQuote={handleCreateQuote}
    onServiceAction={handleServiceAction}
    onProfile={() => setScreen('profile')}
    onMessages={() => setScreen('messages')}
    onNotifications={() => setScreen('notifications')}
    onSignOut={exitAccount}
  />

  return <Welcome
    onCustomer={() => { setAuthRole('cliente'); setAuthMode('signup'); setScreen('auth') }}
    onProvider={() => { setAuthRole('profissional'); setAuthMode('signup'); setScreen('auth') }}
    onLogin={() => { setAuthRole(null); setAuthMode('login'); setScreen('auth') }}
  />
}

function PasswordRecoveryScreen({ onSave, onDone }: { onSave: (password: string) => Promise<void>; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    if (password !== confirmation) {
      setError('As senhas não coincidem.')
      return
    }
    setBusy(true)
    try {
      await onSave(password)
      setSaved(true)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível atualizar sua senha. Solicite um novo link e tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-surface px-5 py-8 text-ink"><section className="w-full max-w-md rounded-3xl border border-white/10 bg-surface-2 p-5 shadow-2xl shadow-black/20 sm:p-8"><span className="icon-box bg-brand/15 text-brand"><ShieldCheck size={21} /></span><h1 className="mt-5 font-sora text-2xl font-bold">{saved ? 'Senha atualizada' : 'Crie uma nova senha'}</h1><p className="mt-2 text-sm leading-6 text-ink-2">{saved ? 'Sua conta está protegida com a nova senha.' : 'Escolha uma senha com pelo menos 6 caracteres para voltar ao ObraFácil.'}</p>{saved ? <button onClick={onDone} className="primary-button mt-7 w-full">Entrar no ObraFácil <ArrowRight size={17} /></button> : <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4"><label className="block"><span className="field-label">Nova senha</span><input autoComplete="new-password" required minLength={6} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="form-control mt-2" /></label><label className="block"><span className="field-label">Confirme a nova senha</span><input autoComplete="new-password" required minLength={6} type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="form-control mt-2" /></label>{error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}<button disabled={busy} className="primary-button w-full disabled:opacity-60">{busy ? 'Salvando...' : 'Atualizar senha'} <ArrowRight size={17} /></button></form>}</section></main>
}

function AppLoading({ message }: { message: string }) {
  return <main className="grid min-h-screen place-items-center bg-surface px-5 text-ink"><div className="text-center"><span className="mx-auto block h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-brand" /><p className="mt-4 text-sm text-ink-2">{message}</p></div></main>
}

function ProfileLoadError({ message, onRetry, onSignOut }: { message: string; onRetry: () => void; onSignOut: () => void }) {
  return <main className="grid min-h-screen place-items-center bg-surface px-5 text-ink"><section className="success-card"><span className="icon-box bg-amber-500/15 text-amber-300"><ShieldCheck size={21} /></span><h1 className="mt-5 font-sora text-xl font-bold">Não foi possível carregar seu perfil</h1><p className="mt-3 text-sm leading-6 text-ink-2">{message}</p><p className="mt-3 text-sm leading-6 text-ink-2">Confira se o SQL de tabelas, gatilho e políticas RLS em <code>supabase-schema.sql</code> já foi executado no projeto Supabase.</p><button onClick={onRetry} className="primary-button mt-6 w-full">Tentar novamente</button><button onClick={onSignOut} className="secondary-button mt-3 w-full">Sair da conta</button></section></main>
}

function categoryName(category: string) {
  return categoryLabel(category)
}

function professionalCategoryNames(professional: DbProfessional) {
  return (professional.categorias?.length ? professional.categorias : [professional.categoria])
    .map(categoryName)
    .join(' · ')
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

function downloadFinancialReport(input: {
  profile: Profile
  professional: DbProfessional | null
  services: (ServiceRecord & { orcamentos: Pick<DbQuote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]
  quoteStats: { enviados: number; aceitos: number }
  totalEarned: number
  quoteConversion: number
}) {
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
  const completed = input.services.filter((service) => service.status === 'concluido')
  const rows: (string | number)[][] = [
    ['Relatório financeiro ObraFácil'],
    ['Profissional', input.profile.nome ?? ''],
    ['Gerado em', new Date().toLocaleString('pt-BR')],
    ['Valor previsto em serviços concluídos', formatMoney(input.totalEarned)],
    ['Serviços concluídos', completed.length],
    ['Orçamentos aceitos', input.quoteStats.aceitos],
    ['Orçamentos enviados', input.quoteStats.enviados],
    ['Taxa de conversão', `${input.quoteConversion}%`],
    ['Avaliação média', input.professional ? Number(input.professional.avaliacao).toFixed(2) : ''],
    ['Observação', 'Valores conforme os orçamentos aceitos; pagamentos são combinados diretamente.'],
    [],
    ['ID do serviço', 'Pedido', 'Conclusão', 'Prazo', 'Descrição', 'Valor do orçamento'],
    ...completed.map((service) => [
      service.id,
      service.pedido_id,
      service.data_conclusao ? new Date(service.data_conclusao).toLocaleDateString('pt-BR') : '',
      service.orcamentos?.prazo ?? '',
      service.orcamentos?.descricao ?? '',
      formatMoney(Number(service.orcamentos?.valor ?? 0)),
    ]),
  ]
  const csv = `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}`
  const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = `obrafacil-relatorio-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

function LiveCustomerDashboard({
  profile, requests, professionals, favoriteProfessionalIds, completedProfessionalIds, loading, error, onRetry, onNewRequest, onCategory,
  onFavoriteRequest, onToggleFavorite, onOpenQuotes, onCancelRequest, onProfile, onMessages, onNotifications, onSignOut,
}: {
  profile: Profile
  requests: (DbRequest & { orcamentos: { count: number }[] })[]
  professionals: DbProfessional[]
  favoriteProfessionalIds: string[]
  completedProfessionalIds: string[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onNewRequest: () => void
  onCategory: (category: string) => void
  onFavoriteRequest: (professional: DbProfessional) => void
  onToggleFavorite: (professionalId: string, favorite: boolean) => Promise<boolean>
  onOpenQuotes: (request: DbRequest) => void
  onCancelRequest: (requestId: string) => Promise<void>
  onProfile: () => void
  onMessages: () => void
  onNotifications: () => void
  onSignOut: () => void
}) {
  const { categories: categoryOptions, error: categoryError } = useServiceCategories()
  const categories = buildCategoryCards(categoryOptions)
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [professionalStatusFilter, setProfessionalStatusFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [professionalStateFilter, setProfessionalStateFilter] = useState('')
  const [professionalCityFilter, setProfessionalCityFilter] = useState('')
  const [professionalSort, setProfessionalSort] = useState<'rating' | 'services' | 'name'>('rating')
  const [requestToCancel, setRequestToCancel] = useState<DbRequest | null>(null)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [favoriteToChange, setFavoriteToChange] = useState<{ professional: DbProfessional; favorite: boolean } | null>(null)
  const [favoriteChangeBusy, setFavoriteChangeBusy] = useState(false)
  const firstName = profile.nome?.split(' ')[0] ?? 'você'
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase('pt-BR')
  const normalizedLocation = locationFilter.trim().toLocaleLowerCase('pt-BR')
  const normalizedProfessionalCity = professionalCityFilter.trim().toLocaleLowerCase('pt-BR')
  const filteredRequests = requests.filter((request) => {
    const matchesCategory = !categoryFilter || request.categoria === categoryFilter
    const matchesStatus = !statusFilter || request.status === statusFilter
    const requestPlace = `${formatBrazilLocation(request.cidade, request.estado)} ${request.localizacao}`.toLocaleLowerCase('pt-BR')
    const matchesLocation = !normalizedLocation || requestPlace.includes(normalizedLocation)
    const searchContent = `${request.descricao} ${requestPlace} ${categoryName(request.categoria)}`.toLocaleLowerCase('pt-BR')
    return matchesCategory && matchesStatus && matchesLocation && (!normalizedSearch || searchContent.includes(normalizedSearch))
  })
  const filteredProfessionals = professionals.filter((professional) => {
    const name = professional.profiles?.nome ?? ''
    const city = professional.profiles?.cidade ?? ''
    const state = professional.profiles?.estado ?? ''
    const coverage = professional.areas_atendimento?.length ? professional.areas_atendimento : [{ cidade: city, estado: state }]
    const places = coverage.map((area) => formatBrazilLocation(area.cidade, area.estado))
    const place = places.join(' · ')
    const matchesCategory = !categoryFilter || (professional.categorias ?? [professional.categoria]).includes(categoryFilter)
    const matchesStatus = !professionalStatusFilter || (professionalStatusFilter === 'online' ? professional.disponivel : !professional.disponivel)
    const matchesLocation = !normalizedLocation || places.some((area) => area.toLocaleLowerCase('pt-BR').includes(normalizedLocation))
    const matchesState = !professionalStateFilter || coverage.some((area) => area.estado.toUpperCase() === professionalStateFilter)
    const matchesCity = !normalizedProfessionalCity || coverage.some((area) => area.cidade.toLocaleLowerCase('pt-BR').includes(normalizedProfessionalCity))
    const searchContent = `${name} ${place} ${professional.descricao ?? ''} ${professionalCategoryNames(professional)}`.toLocaleLowerCase('pt-BR')
    return matchesCategory && matchesStatus && matchesLocation && matchesState && matchesCity && (!normalizedSearch || searchContent.includes(normalizedSearch))
  }).sort((first, second) => {
    if (professionalSort === 'services') return second.total_servicos - first.total_servicos || Number(second.avaliacao) - Number(first.avaliacao)
    if (professionalSort === 'name') return (first.profiles?.nome ?? '').localeCompare(second.profiles?.nome ?? '', 'pt-BR')
    return Number(second.avaliacao) - Number(first.avaliacao) || second.total_servicos - first.total_servicos
  })
  const hasActiveFilters = Boolean(searchTerm || categoryFilter || statusFilter || professionalStatusFilter || locationFilter || professionalStateFilter || professionalCityFilter || professionalSort !== 'rating')
  const favoriteProfessionals = professionals.filter((professional) => favoriteProfessionalIds.includes(professional.id))
  const confirmCancelRequest = async () => {
    if (!requestToCancel) return
    setCancelBusy(true)
    setCancelError(null)
    try {
      await onCancelRequest(requestToCancel.id)
      setRequestToCancel(null)
    } catch (actionError) {
      setCancelError(actionError instanceof Error ? actionError.message : 'Não foi possível cancelar o pedido. Atualize a tela e tente novamente.')
    } finally {
      setCancelBusy(false)
    }
  }
  const confirmFavoriteChange = async () => {
    if (!favoriteToChange) return
    setFavoriteChangeBusy(true)
    try {
      const saved = await onToggleFavorite(favoriteToChange.professional.id, favoriteToChange.favorite)
      if (!saved) {
        toast.error('Não foi possível atualizar seus favoritos. Tente novamente.')
        return
      }
      toast.success(favoriteToChange.favorite ? 'Profissional adicionado aos favoritos.' : 'Profissional removido dos favoritos.')
      setFavoriteToChange(null)
    } finally {
      setFavoriteChangeBusy(false)
    }
  }
  return <main className="min-h-screen bg-surface text-ink"><ConfirmActionDialog
    open={Boolean(favoriteToChange)}
    onOpenChange={(open) => { if (!open) setFavoriteToChange(null) }}
    title={favoriteToChange?.favorite ? 'Adicionar aos favoritos?' : 'Remover dos favoritos?'}
    description={favoriteToChange ? `${favoriteToChange.favorite ? 'Adicionar' : 'Remover'} ${favoriteToChange.professional.profiles?.nome ?? categoryName(favoriteToChange.professional.categoria)} ${favoriteToChange.favorite ? 'à' : 'da'} sua lista de profissionais frequentes?` : ''}
    confirmLabel={favoriteToChange?.favorite ? 'Adicionar favorito' : 'Remover favorito'}
    busyLabel="Atualizando favoritos..."
    busy={favoriteChangeBusy}
    danger={favoriteToChange ? !favoriteToChange.favorite : false}
    onConfirm={confirmFavoriteChange}
  />
    <div className="mx-auto max-w-6xl pb-28">
      <AppHeader onNotifications={onNotifications} />
      {categoryError && <p role="status" className="mx-5 mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100 sm:mx-8">{categoryError} Execute `supabase-categorias-migration.sql` no Supabase para liberar o catálogo nacional ampliado.</p>}
      <section id="customer-orders" className="px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm text-ink-2">Olá, {firstName} 👋</p><h1 className="mt-1 font-sora text-2xl font-bold">O que vamos resolver?</h1></div>
          <button onClick={onSignOut} className="text-sm text-ink-3 hover:text-white">Sair</button>
        </div>
        <button onClick={onNewRequest} className="search-bar mt-6 w-full text-left"><Search size={19} /><span>Descreva o serviço que você precisa</span><Plus className="ml-auto text-brand" size={20} /></button>
        <div className="mt-8 flex items-center justify-between"><h2 className="section-title">Categorias</h2><Pill tone="orange">{formatBrazilLocation(profile.cidade, profile.estado) || 'Brasil'}</Pill></div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{categories.map((category) => { const Icon = category.icon; return <button key={category.value} onClick={() => onCategory(category.value)} className="category-card text-left"><span className={`icon-box ${category.iconClass}`}><Icon size={20} /></span><strong>{category.name}</strong><small>{category.description}</small></button> })}</div>

        <section aria-label="Filtros de pedidos e profissionais" className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <h2 className="font-sora text-base font-bold">Buscar serviços e profissionais</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="sm:col-span-2 lg:col-span-1"><span className="sr-only">Buscar</span><span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" size={17} /><input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} className="form-control pl-10" placeholder="Descrição ou profissional" /></span></label>
            <label><span className="sr-only">Categoria</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="form-control"><option value="">Todas as categorias</option>{categories.map((item) => <option key={item.value} value={item.value}>{item.name}</option>)}</select></label>
            <label><span className="sr-only">Status do pedido</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="form-control"><option value="">Todos os status</option><option value="aberto">Aberto</option><option value="em_orcamento">Em orçamento</option><option value="agendado">Agendado</option><option value="em_execucao">Em execução</option><option value="concluido">Concluído</option><option value="cancelado">Cancelado</option><option value="disputa">Em disputa</option></select></label>
            <label><span className="sr-only">Localização</span><span className="relative block"><MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" size={17} /><input value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} className="form-control pl-10" placeholder="UF, cidade ou bairro" /></span></label>
            <label><span className="sr-only">Disponibilidade profissional</span><select value={professionalStatusFilter} onChange={(event) => setProfessionalStatusFilter(event.target.value)} className="form-control"><option value="">Qualquer disponibilidade</option><option value="online">Profissional online</option><option value="offline">Profissional offline</option></select></label>
            <label><span className="sr-only">Estado do profissional</span><select value={professionalStateFilter} onChange={(event) => setProfessionalStateFilter(event.target.value)} className="form-control"><option value="">Todos os estados</option>{brazilianStates.map((state) => <option key={state.uf} value={state.uf}>{state.uf} · {state.name}</option>)}</select></label>
            <label><span className="sr-only">Cidade do profissional</span><input value={professionalCityFilter} onChange={(event) => setProfessionalCityFilter(event.target.value)} className="form-control" placeholder="Cidade do profissional" /></label>
            <label><span className="sr-only">Ordenar profissionais</span><select value={professionalSort} onChange={(event) => setProfessionalSort(event.target.value as typeof professionalSort)} className="form-control"><option value="rating">Maior avaliação</option><option value="services">Mais serviços concluídos</option><option value="name">Nome A–Z</option></select></label>
          </div>
          {hasActiveFilters && <button onClick={() => { setSearchTerm(''); setCategoryFilter(''); setStatusFilter(''); setProfessionalStatusFilter(''); setLocationFilter(''); setProfessionalStateFilter(''); setProfessionalCityFilter(''); setProfessionalSort('rating') }} className="mt-3 text-sm font-semibold text-brand">Limpar filtros</button>}
        </section>

        <section className="mt-8" aria-labelledby="favorites-heading"><div className="flex items-center justify-between gap-3"><div><h2 id="favorites-heading" className="section-title">Profissionais favoritos</h2><p className="mt-1 text-sm text-ink-2">Abra um novo pedido já direcionado a alguém de confiança.</p></div><Pill>{favoriteProfessionals.length}</Pill></div>{favoriteProfessionals.length === 0 ? <p className="request-card mt-3 text-sm text-ink-2">Depois de concluir um serviço, você pode salvar o profissional aqui.</p> : <div className="mt-3 grid gap-3 md:grid-cols-2">{favoriteProfessionals.map((professional) => { const name = professional.profiles?.nome ?? categoryName(professional.categoria); return <article key={professional.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 shadow-lg shadow-black/10 backdrop-blur-xl"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{name}</h3><p className="mt-1 text-sm text-ink-2">{professionalCategoryNames(professional)} · {formatBrazilLocation(professional.profiles?.cidade, professional.profiles?.estado)}</p></div><Pill tone={professional.disponivel ? 'green' : 'neutral'}>{professional.disponivel ? 'Online' : 'Offline'}</Pill></div><div className="mt-4 flex gap-2"><button disabled={!professional.disponivel} onClick={() => onFavoriteRequest(professional)} className="primary-button min-h-10 flex-1 text-sm disabled:opacity-50">Novo pedido com este profissional <ArrowRight size={15} /></button><button onClick={() => setFavoriteToChange({ professional, favorite: false })} aria-label={`Remover ${name} dos favoritos`} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2.5 text-amber-300"><Star size={17} fill="currentColor" /></button></div></article> })}</div>}</section>

        <div className="mt-9 flex items-center justify-between"><h2 className="section-title">Seus pedidos</h2><button onClick={onNewRequest} className="text-sm font-semibold text-brand">Novo pedido</button></div>
        {error && <div role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{error}<button onClick={onRetry} className="ml-2 font-semibold underline">Tentar novamente</button></div>}
        {loading && requests.length === 0 ? <p className="mt-3 text-sm text-ink-3">Carregando pedidos...</p> : requests.length === 0 ? <div className="request-card mt-3"><p className="font-semibold">Você ainda não abriu um pedido.</p><p className="mt-1 text-sm text-ink-2">Conte o que precisa e receba orçamentos de profissionais da região.</p><button onClick={onNewRequest} className="primary-button mt-4 min-h-10 text-sm">Criar primeiro pedido <ArrowRight size={16} /></button></div> : filteredRequests.length === 0 ? <p className="request-card mt-3 text-sm text-ink-2">Nenhum pedido corresponde aos filtros selecionados.</p> : <div className="mt-3 space-y-3">{filteredRequests.map((request) => {
          const count = request.orcamentos?.[0]?.count ?? 0
          return <article key={request.id} className="request-card"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex gap-3"><span className="icon-box bg-brand/15 text-brand"><Wrench size={19} /></span><div><h3 className="font-semibold">{categoryName(request.categoria)}</h3><p className="mt-1 max-w-xl text-sm text-ink-2">{request.descricao}</p><RequestPhotoGallery request={request} /><p className="mt-2 text-xs text-ink-3"><MapPin className="mr-1 inline" size={13} />{formatBrazilLocation(request.cidade, request.estado)} · {request.localizacao} · {request.urgencia === 'urgente' ? 'Urgente' : 'Normal'}</p></div></div><Pill tone={request.status === 'concluido' ? 'green' : 'orange'}>{request.status.replaceAll('_', ' ')}</Pill></div><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => onOpenQuotes(request)} className="secondary-button min-h-10 text-sm">{count ? `Ver ${count} orçamento${count === 1 ? '' : 's'}` : 'Acompanhar pedido'} <ChevronRight size={16} /></button>{['aberto', 'em_orcamento'].includes(request.status) && <button onClick={() => { setCancelError(null); setRequestToCancel(request) }} className="touch-button min-h-10 rounded-xl border border-red-400/25 bg-red-400/5 px-3 text-sm font-semibold text-red-200 hover:bg-red-400/10">Cancelar pedido <X size={15} /></button>}</div></article>
        })}</div>}

        {requestToCancel && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"><section role="dialog" aria-modal="true" aria-labelledby="cancel-request-title" className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-2 p-5 shadow-2xl sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">CANCELAMENTO</p><h2 id="cancel-request-title" className="mt-2 font-sora text-xl font-bold">Cancelar este pedido?</h2></div><button type="button" onClick={() => setRequestToCancel(null)} disabled={cancelBusy} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2 disabled:opacity-50" aria-label="Fechar"><X size={18} /></button></div><p className="mt-3 text-sm leading-6 text-ink-2">O pedido será encerrado e não poderá mais receber propostas. Profissionais que já enviaram orçamento serão avisados. Pedidos com serviço agendado precisam ser tratados pelo atendimento.</p>{cancelError && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{cancelError}</p>}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" disabled={cancelBusy} onClick={() => setRequestToCancel(null)} className="secondary-button min-h-10 text-sm">Manter pedido</button><button type="button" disabled={cancelBusy} onClick={() => void confirmCancelRequest()} className="min-h-10 rounded-xl bg-red-500 px-4 text-sm font-semibold text-white hover:bg-red-400 disabled:opacity-60">{cancelBusy ? 'Cancelando...' : 'Confirmar cancelamento'}</button></div></section></div>}

        <div className="mt-9"><h2 className="section-title">Profissionais cadastrados</h2><p className="mt-1 text-sm text-ink-2">Confira especialidade, localização e disponibilidade no ObraFácil.</p></div>
        {professionals.length === 0 ? <div className="request-card mt-3 text-sm text-ink-2">Ainda não há profissionais online. Você pode abrir um pedido e receber propostas quando alguém responder.</div> : filteredProfessionals.length === 0 ? <p className="request-card mt-3 text-sm text-ink-2">Nenhum profissional corresponde aos filtros selecionados.</p> : <div className="mt-3 grid gap-3 lg:grid-cols-3">{filteredProfessionals.map((professional) => {
          const name = professional.profiles?.nome ?? categoryName(professional.categoria)
          const initials = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
          const favorite = favoriteProfessionalIds.includes(professional.id)
          const canFavorite = completedProfessionalIds.includes(professional.id)
          const reviewCount = professional.avaliacoes?.length ?? 0
          const reviewComments = (professional.avaliacoes ?? []).filter((review) => review.comentario?.trim()).slice(0, 2)
          return <article key={professional.id} className="professional-card"><div className="flex items-start gap-3"><span className="avatar bg-brand">{initials}</span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><div><h3 className="truncate font-semibold">{name}</h3><p className="mt-1 text-sm text-ink-2">{professionalCategoryNames(professional)} · {formatBrazilLocation(professional.profiles?.cidade, professional.profiles?.estado)}</p></div><Pill tone={professional.disponivel ? 'green' : 'neutral'}>{professional.disponivel ? 'Online' : 'Offline'}</Pill></div><div className="mt-4 flex items-center gap-3 text-xs text-ink-2"><span className="inline-flex items-center gap-1 text-amber-300"><Star size={13} fill="currentColor" /> {reviewCount ? Number(professional.avaliacao).toFixed(1) : 'Sem nota'}</span><span>{professional.total_servicos} serviços</span><span>{reviewCount} avaliações</span></div><p className="mt-3 text-sm text-ink-2">{professional.descricao || 'Profissional cadastrado na região.'}</p><div className="mt-3 space-y-2">{reviewComments.length ? reviewComments.map((review, index) => <blockquote key={`${review.created_at}-${index}`} className="rounded-lg bg-white/[0.04] p-3 text-xs leading-5 text-ink-2">“{review.comentario?.slice(0, 240)}{(review.comentario?.length ?? 0) > 240 ? '…' : ''}”</blockquote>) : <p className="text-xs text-ink-3">Ainda não há comentários de clientes.</p>}</div>{favorite || canFavorite ? <button onClick={() => setFavoriteToChange({ professional, favorite: !favorite })} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-amber-300">{favorite ? <Star size={16} fill="currentColor" /> : <Star size={16} />} {favorite ? 'Favorito' : 'Adicionar aos favoritos'}</button> : <p className="mt-4 text-xs text-ink-3">Favoritos disponíveis após um serviço concluído.</p>}</div></div></article>
        })}</div>}
      </section>
    </div>
    <nav className="mobile-nav"><button className="text-brand" aria-current="page"><House size={19} /><span>Início</span></button><button onClick={() => document.getElementById('customer-orders')?.scrollIntoView({ behavior: 'smooth' })}><FileText size={19} /><span>Pedidos</span></button><button onClick={onNewRequest} className="nav-new" aria-label="Novo pedido"><Plus size={22} /></button><button onClick={onMessages}><MessageCircle size={19} /><span>Mensagens</span></button><button onClick={onProfile}><UserRoundCheck size={19} /><span>Perfil</span></button></nav>
  </main>
}

function LiveProviderDashboard({
  profile, professional, requests, services, quoteStats, online, loading, error, onRetry, onToggleAvailability,
  onCreateQuote, onServiceAction, onProfile, onMessages, onNotifications, onSignOut,
}: {
  profile: Profile
  professional: DbProfessional | null
  requests: DbRequest[]
  services: (ServiceRecord & { orcamentos: Pick<DbQuote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]
  quoteStats: { enviados: number; aceitos: number }
  online: boolean
  loading: boolean
  error: string | null
  onRetry: () => void
  onToggleAvailability: () => void
  onCreateQuote: (request: DbRequest, quote: { valorHora: number; horasEstimadas: number; custoMateriais: number; custoDeslocamento: number; prazo: string; descricao: string; dataAgendamentoProposto: string | null }) => Promise<void>
  onServiceAction: (action: 'start' | 'request-confirmation' | 'complete', serviceId: string, code?: string) => Promise<void>
  onProfile: () => void
  onMessages: () => void
  onNotifications: () => void
  onSignOut: () => void
}) {
  const { error: categoryError } = useServiceCategories()
  const [quotingRequest, setQuotingRequest] = useState<DbRequest | null>(null)
  const [hourlyRate, setHourlyRate] = useState('')
  const [estimatedHours, setEstimatedHours] = useState('1')
  const [materialsCost, setMaterialsCost] = useState('0')
  const [travelCost, setTravelCost] = useState('0')
  const [proposedSchedule, setProposedSchedule] = useState('')
  const [deadline, setDeadline] = useState('Até 2 dias')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const completedServices = services.filter((service) => service.status === 'concluido')
  const totalEarned = completedServices.reduce((total, service) => total + Number(service.orcamentos?.valor ?? 0), 0)
  const quoteConversion = quoteStats.enviados ? Math.round((quoteStats.aceitos / quoteStats.enviados) * 100) : 0
  const proposedTotal = Math.round(((Number(hourlyRate) || 0) * (Number(estimatedHours) || 0) + (Number(materialsCost) || 0) + (Number(travelCost) || 0)) * 100) / 100
  const earliestSchedule = new Date(Date.now() + 60 * 60 * 1000 - new Date().getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 16)

  const submitQuote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!quotingRequest) return
    setSaving(true)
    setFormError(null)
    try {
      await onCreateQuote(quotingRequest, {
        valorHora: Number(hourlyRate),
        horasEstimadas: Number(estimatedHours),
        custoMateriais: Number(materialsCost || 0),
        custoDeslocamento: Number(travelCost || 0),
        prazo: deadline.trim(),
        descricao: description.trim(),
        dataAgendamentoProposto: proposedSchedule ? new Date(proposedSchedule).toISOString() : null,
      })
      setSuccess('Orçamento enviado. O cliente poderá comparar sua proposta.')
      setQuotingRequest(null)
      setHourlyRate('')
      setEstimatedHours('1')
      setMaterialsCost('0')
      setTravelCost('0')
      setProposedSchedule('')
      setDescription('')
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : 'Não foi possível enviar seu orçamento.')
    } finally {
      setSaving(false)
    }
  }

  const name = profile.nome?.split(' ')[0] ?? 'Profissional'
  return <main className="min-h-screen bg-surface text-ink"><div className="mx-auto max-w-6xl pb-28"><AppHeader onNotifications={onNotifications} />{categoryError && <p role="status" className="mx-5 mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100 sm:mx-8">{categoryError} Execute `supabase-categorias-migration.sql` no Supabase para liberar o catálogo nacional ampliado.</p>}<section className="px-5 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-ink-2">Olá, {name}</p><h1 className="mt-1 font-sora text-2xl font-bold">Seu painel de trabalho</h1></div><button onClick={onSignOut} className="text-sm text-ink-3 hover:text-white">Sair</button></div>
    {error && <div role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{error}<button onClick={onRetry} className="ml-2 font-semibold underline">Tentar novamente</button></div>}
    {!professional && <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">O perfil profissional ainda não foi criado. Confira se o SQL do app foi executado e entre novamente.</div>}
    <button disabled={!professional} onClick={onToggleAvailability} aria-pressed={online} className={`status-card mt-6 w-full text-left ${online ? 'online' : ''} disabled:opacity-60`}><span className={`icon-box ${online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-ink-3'}`}>{online ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}</span><span><strong>{online ? 'Online — recebendo pedidos' : 'Offline — você não aparece nas buscas'}</strong><small>Toque para {online ? 'pausar' : 'receber'} novos pedidos</small></span><ChevronRight className="ml-auto text-ink-3" size={20} /></button>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="section-title">Resumo financeiro</h2><p className="mt-1 text-xs text-ink-2">Valores previstos conforme orçamentos de serviços concluídos.</p></div><button type="button" onClick={() => downloadFinancialReport({ profile, professional, services, quoteStats, totalEarned, quoteConversion })} className="secondary-button min-h-10 text-sm"><Download size={16} /> Baixar relatório CSV</button></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric icon={<CircleDollarSign size={19} />} label="Total em serviços concluídos" value={formatMoney(totalEarned)} tone="text-emerald-300" detail={`${completedServices.length} serviço${completedServices.length === 1 ? '' : 's'} · conforme orçamentos; pagamento fora do app`} /><Metric icon={<BriefcaseBusiness size={19} />} label="Orçamentos aceitos" value={String(quoteStats.aceitos)} detail={`${quoteStats.enviados} enviados no total`} /><Metric icon={<ArrowRight size={19} />} label="Conversão de orçamentos" value={`${quoteConversion}%`} tone="text-sky-300" detail="aceitos ÷ enviados" /><Metric icon={<Star size={19} fill="currentColor" />} label="Avaliação média · ao vivo" value={professional ? Number(professional.avaliacao).toFixed(1) : '—'} tone="text-amber-300" detail={formatBrazilLocation(profile.cidade, profile.estado)} /></div>
    <div className="mt-9"><h2 className="section-title">Serviços contratados</h2>{services.length === 0 ? <p className="mt-2 text-sm text-ink-3">Seus serviços agendados e em andamento aparecerão aqui.</p> : <div className="mt-3 grid gap-3 lg:grid-cols-2">{services.map((service) => <ProviderServiceCard key={service.id} service={service} onAction={onServiceAction} />)}</div>}</div>
    <div className="mt-9 flex items-center justify-between"><div><h2 className="section-title">Pedidos abertos das suas especialidades</h2><p className="mt-1 text-sm text-ink-2">{professional ? professionalCategoryNames(professional) : 'Cadastre suas especialidades'}</p></div><Pill tone={online ? 'green' : 'neutral'}>{online ? 'Disponível' : 'Pausado'}</Pill></div>
    {loading && requests.length === 0 ? <p className="mt-3 text-sm text-ink-3">Carregando pedidos...</p> : requests.length === 0 ? <div className="request-card mt-3 text-sm text-ink-2">Nenhum pedido aberto no momento. Quando um cliente da sua cidade ou estado solicitar seu serviço, ele aparecerá aqui.</div> : <div className="mt-3 grid gap-3 lg:grid-cols-2">{requests.map((request) => <article key={request.id} className="request-card"><div className="flex items-start justify-between gap-3"><div><h3 className="font-sora font-bold">{categoryName(request.categoria)} · {request.urgencia === 'urgente' ? 'Urgente' : 'Normal'}</h3><p className="mt-1 text-xs font-medium text-brand">{request.modo_atendimento === 'rapido' ? 'Cliente busca atendimento rápido' : 'Cliente quer comparar propostas'}</p><p className="mt-1 text-sm text-ink-2"><MapPin className="mr-1 inline" size={14} />{formatBrazilLocation(request.cidade, request.estado)} · {request.localizacao}</p></div><Pill tone={request.urgencia === 'urgente' ? 'orange' : 'neutral'}>{request.status}</Pill></div><p className="mt-4 text-sm leading-6 text-ink-2">{request.descricao}</p><RequestPhotoGallery request={request} /><p className="mt-3 text-xs text-ink-3">Recebido em {new Date(request.created_at).toLocaleDateString('pt-BR')}</p><button onClick={() => { setFormError(null); setQuotingRequest(request) }} disabled={!online || !professional} className="primary-button mt-4 min-h-10 w-full text-sm disabled:cursor-not-allowed disabled:opacity-50">Enviar orçamento <Send size={16} /></button></article>)}</div>}
    {quotingRequest && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4"><form onSubmit={submitQuote} className="w-full max-w-lg rounded-2xl border border-white/10 bg-surface-2 p-5 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">NOVA PROPOSTA · CONFIRMAÇÃO DO PROFISSIONAL</p><h2 className="mt-2 font-sora text-xl font-bold">Monte sua proposta</h2><p className="mt-1 text-sm text-ink-2">{categoryName(quotingRequest.categoria)} · {formatBrazilLocation(quotingRequest.cidade, quotingRequest.estado)} · {quotingRequest.localizacao}</p></div><button type="button" onClick={() => setQuotingRequest(null)} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar">×</button></div><p className="mt-4 text-sm text-ink-2">Informe seu valor por hora e os custos previstos. O cliente confirma ao aceitar a proposta.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label><span className="field-label">Valor por hora (R$)</span><input required type="number" min="0.01" step="0.01" value={hourlyRate} onChange={(event) => setHourlyRate(event.target.value)} className="form-control mt-2" placeholder="80,00" /></label><label><span className="field-label">Horas estimadas</span><input required type="number" min="0.25" max="500" step="0.25" value={estimatedHours} onChange={(event) => setEstimatedHours(event.target.value)} className="form-control mt-2" /></label><label><span className="field-label">Materiais (R$)</span><input type="number" min="0" step="0.01" value={materialsCost} onChange={(event) => setMaterialsCost(event.target.value)} className="form-control mt-2" /></label><label><span className="field-label">Deslocamento (R$)</span><input type="number" min="0" step="0.01" value={travelCost} onChange={(event) => setTravelCost(event.target.value)} className="form-control mt-2" /></label></div><div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4"><div className="flex items-center justify-between text-sm text-ink-2"><span>{formatMoney(Number(hourlyRate) || 0)} × {Number(estimatedHours) || 0} h</span><span>{formatMoney((Number(hourlyRate) || 0) * (Number(estimatedHours) || 0))}</span></div><div className="mt-1 flex items-center justify-between text-sm text-ink-2"><span>Materiais + deslocamento</span><span>{formatMoney((Number(materialsCost) || 0) + (Number(travelCost) || 0))}</span></div><div className="mt-3 flex items-center justify-between border-t border-emerald-500/20 pt-3 font-semibold"><span>Total proposto</span><strong>{formatMoney(proposedTotal)}</strong></div><p className="mt-2 text-xs leading-5 text-ink-3">A cobrança não acontece pelo ObraFácil neste momento.</p></div><label className="mt-4 block"><span className="field-label">Prazo de execução</span><input required value={deadline} onChange={(event) => setDeadline(event.target.value)} className="form-control mt-2" placeholder="Ex.: amanhã à tarde" /></label><label className="mt-4 block"><span className="field-label">Sugestão de data e horário</span><input type="datetime-local" min={earliestSchedule} value={proposedSchedule} onChange={(event) => setProposedSchedule(event.target.value)} className="form-control mt-2" /></label><label className="mt-4 block"><span className="field-label">Escopo e condições</span><textarea required minLength={10} value={description} onChange={(event) => setDescription(event.target.value)} className="form-control mt-2 min-h-24 resize-y" placeholder="Descreva o que está incluído, materiais e condições." /></label>{formError && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{formError}</p>}<button disabled={saving || proposedTotal <= 0} className="primary-button mt-5 w-full disabled:opacity-60">{saving ? 'Enviando...' : 'Confirmar e enviar proposta'} <Send size={16} /></button></form></div>}
    {success && <p role="status" className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">{success}</p>}
  </section></div><nav className="mobile-nav"><button onClick={onRetry} className="text-brand"><House size={19} /><span>Início</span></button><button onClick={onRetry}><FileText size={19} /><span>Pedidos</span></button><button onClick={onMessages} className="nav-new" aria-label="Mensagens"><MessageCircle size={21} /></button><button onClick={onNotifications}><Bell size={19} /><span>Avisos</span></button><button onClick={onProfile}><UserRoundCheck size={19} /><span>Perfil</span></button></nav></main>
}

function ProviderServiceCard({ service, onAction }: {
  service: ServiceRecord & { orcamentos: Pick<DbQuote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> }
  onAction: (action: 'start' | 'request-confirmation' | 'complete', serviceId: string, code?: string) => Promise<void>
}) {
  const [code, setCode] = useState('')
  const [pinModalOpen, setPinModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const action = service.status === 'agendado'
    ? { type: 'start' as const, label: 'Iniciar serviço' }
    : service.status === 'em_execucao'
      ? { type: 'request-confirmation' as const, label: 'Solicitar confirmação do cliente' }
      : null

  const runAction = async (type: 'start' | 'request-confirmation' | 'complete', confirmationCode?: string) => {
    setBusy(true)
    setError(null)
    try {
      await onAction(type, service.id, confirmationCode)
      return true
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Não foi possível atualizar o serviço.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const statusLabel = service.status === 'aguardando_confirmacao'
    ? 'Aguardando código do cliente'
    : service.status.replaceAll('_', ' ')

  return <article className="request-card">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-sora font-bold">Serviço #{service.id.slice(0, 8)}</h3><p className="mt-1 text-sm text-ink-2">{formatMoney(Number(service.orcamentos?.valor ?? 0))} · prazo: {service.orcamentos?.prazo ?? 'a combinar'}</p>{service.orcamentos?.valor_hora != null && <p className="mt-1 text-xs text-ink-3">{formatMoney(Number(service.orcamentos.valor_hora))}/h × {service.orcamentos.horas_estimadas ?? 0} h · materiais {formatMoney(Number(service.orcamentos.custo_materiais ?? 0))} · deslocamento {formatMoney(Number(service.orcamentos.custo_deslocamento ?? 0))}</p>}{service.data_agendamento && <p className="mt-1 text-xs font-medium text-sky-200">Agendado para {new Date(service.data_agendamento).toLocaleString('pt-BR')}</p>}</div><Pill tone={service.status === 'concluido' ? 'green' : 'orange'}>{statusLabel}</Pill></div>
    {service.orcamentos?.descricao && <p className="mt-3 text-sm leading-6 text-ink-2">{service.orcamentos.descricao}</p>}
    {action && <button disabled={busy} onClick={() => void runAction(action.type)} className="primary-button mt-4 min-h-10 w-full text-sm disabled:opacity-60">{busy ? 'Salvando...' : action.label} <ArrowRight size={16} /></button>}
    {service.status === 'aguardando_confirmacao' && <button onClick={() => { setError(null); setPinModalOpen(true) }} className="primary-button mt-4 min-h-10 w-full text-sm">Confirmar conclusão com PIN <ShieldCheck size={16} /></button>}
    {service.status === 'concluido' && <p className="mt-4 text-sm text-emerald-200">Conclusão confirmada pelo cliente.</p>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {pinModalOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4"><form onSubmit={(event) => { event.preventDefault(); void (async () => { if (await runAction('complete', code)) { setPinModalOpen(false); setCode('') } })() }} className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-2 p-5 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">VALIDAÇÃO DE SEGURANÇA</p><h2 className="mt-2 font-sora text-xl font-bold">PIN de conclusão</h2><p className="mt-2 text-sm leading-6 text-ink-2">Peça ao cliente o código somente depois de conferir o serviço. Cinco tentativas incorretas bloqueiam novas validações.</p></div><button type="button" onClick={() => setPinModalOpen(false)} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar modal"><X size={18} /></button></div><label className="mt-5 block"><span className="field-label">PIN de 4 dígitos informado pelo cliente</span><input autoFocus inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))} className="code-input mt-2" placeholder="•  •  •  •" /></label>{error && <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}<button disabled={busy || code.length !== 4} className="primary-button mt-5 w-full disabled:opacity-50">{busy ? 'Validando...' : 'Validar PIN e concluir'} <Check size={16} /></button></form></div>}
  </article>
}

function LiveQuoteComparison({ request, quotes: requestQuotes, busy, error, onBack, onAccept, onReload, onMessages }: {
  request: DbRequest
  quotes: DbQuote[]
  busy: boolean
  error: string | null
  onBack: () => void
  onAccept: (quote: DbQuote) => Promise<boolean>
  onReload: () => void
  onMessages: () => void
}) {
  const [quoteToAccept, setQuoteToAccept] = useState<DbQuote | null>(null)
  const [accepting, setAccepting] = useState(false)
  const confirmAcceptance = async () => {
    if (!quoteToAccept) return
    setAccepting(true)
    try {
      const accepted = await onAccept(quoteToAccept)
      if (accepted) {
        toast.success('Orçamento aceito. O acompanhamento do serviço foi aberto.')
        setQuoteToAccept(null)
      }
    } finally {
      setAccepting(false)
    }
  }
  const handleQuoteAction = (quote: DbQuote) => {
    if (quote.status === 'aceito') {
      void onAccept(quote).then((opened) => { if (opened) toast.success('Acompanhamento do serviço aberto.') })
      return
    }
    setQuoteToAccept(quote)
  }
  return <main className="min-h-screen bg-surface text-ink"><ConfirmActionDialog
    open={Boolean(quoteToAccept)}
    onOpenChange={(open) => { if (!open) setQuoteToAccept(null) }}
    title="Aceitar este orçamento?"
    description={quoteToAccept ? `${quoteToAccept.profissionais?.profiles?.nome ?? 'O profissional'} propôs ${formatMoney(Number(quoteToAccept.valor))} com prazo de ${quoteToAccept.prazo}. O profissional confirma ao enviar a proposta; ao aceitar, você confirma o valor total, o escopo e a data sugerida. O ObraFácil ainda não processa pagamentos.` : ''}
    confirmLabel="Aceitar e agendar"
    busyLabel="Aceitando orçamento..."
    busy={accepting || busy}
    onConfirm={confirmAcceptance}
  /><div className="mx-auto max-w-3xl pb-10"><AppHeader onBack={onBack} label="Orçamentos" /><section className="px-5 sm:px-8"><Pill tone="orange">{request.status.replaceAll('_', ' ')}</Pill><h1 className="mt-4 font-sora text-2xl font-bold">{categoryName(request.categoria)}</h1><p className="mt-2 text-sm leading-6 text-ink-2">{request.descricao}</p><p className="mt-2 text-sm text-ink-3"><MapPin className="mr-1 inline" size={14} />{formatBrazilLocation(request.cidade, request.estado)} · {request.localizacao}</p><div className="mt-7 flex items-center justify-between"><h2 className="section-title">Propostas recebidas</h2><button onClick={onReload} disabled={busy} className="text-sm font-semibold text-brand disabled:opacity-50">Atualizar</button></div>{error && <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}{busy && requestQuotes.length === 0 ? <p className="mt-3 text-sm text-ink-3">Carregando orçamentos...</p> : requestQuotes.length === 0 ? <div className="request-card mt-3"><p className="font-semibold">Ainda não chegaram orçamentos.</p><p className="mt-1 text-sm text-ink-2">Você pode voltar ao painel e acompanhar este pedido.</p></div> : <div className="mt-3 space-y-3">{requestQuotes.map((quote) => {
    const provider = quote.profissionais?.profiles?.nome ?? 'Profissional'
    const category = quote.profissionais?.categoria ? categoryName(quote.profissionais.categoria) : 'Serviços gerais'
    const expired = Boolean(quote.validade_em && Date.parse(quote.validade_em) <= Date.now())
    return <article key={quote.id} className="quote-card"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-sora font-bold">{provider}</h3><p className="mt-1 text-sm text-ink-2">{category} · prazo: {quote.prazo}</p></div><strong className="font-sora text-lg">{formatMoney(Number(quote.valor))}</strong></div>{quote.valor_hora != null && <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] p-3 text-xs text-ink-2"><span>Valor/hora: {formatMoney(Number(quote.valor_hora))}</span><span>Horas estimadas: {quote.horas_estimadas ?? '—'}</span><span>Materiais: {formatMoney(Number(quote.custo_materiais ?? 0))}</span><span>Deslocamento: {formatMoney(Number(quote.custo_deslocamento ?? 0))}</span></div>}{quote.data_agendamento_proposto && <p className="mt-3 text-xs font-medium text-sky-200">Data sugerida: {new Date(quote.data_agendamento_proposto).toLocaleString('pt-BR')}</p>}{quote.validade_em && <p className="mt-1 text-xs text-ink-3">Válida até {new Date(quote.validade_em).toLocaleString('pt-BR')}</p>}<p className="mt-4 text-sm leading-6 text-ink-2">{quote.descricao}</p>{expired && quote.status === 'pendente' && <p className="mt-3 text-xs text-amber-200">Esta proposta expirou. Peça ao profissional para enviar uma nova.</p>}<div className="mt-4 flex items-center justify-between border-t border-white/5 pt-4"><Pill tone={quote.status === 'aceito' ? 'green' : quote.status === 'recusado' || expired ? 'neutral' : 'orange'}>{expired && quote.status === 'pendente' ? 'expirado' : quote.status}</Pill>{(quote.status === 'pendente' || quote.status === 'aceito') && <button disabled={busy} onClick={onMessages} className='secondary-button min-h-10 text-sm disabled:opacity-50'><MessageCircle size={15} /> Conversar</button>}{quote.status === 'pendente' && <button disabled={busy || expired} onClick={() => handleQuoteAction(quote)} className="primary-button min-h-10 text-sm disabled:opacity-50">{expired ? 'Proposta expirada' : 'Aceitar proposta'} <ArrowRight size={16} /></button>}{quote.status === 'aceito' && <button disabled={busy} onClick={() => handleQuoteAction(quote)} className="primary-button min-h-10 text-sm disabled:opacity-50">Acompanhar serviço <ArrowRight size={16} /></button>}</div></article>
  })}</div>}<p className="mt-6 text-xs leading-5 text-ink-3">A aceitação cria o agendamento no app. O pagamento real ainda não está integrado.</p></section></div></main>
}

function LiveServiceTracking({ request, quote, service, role, clientId, onFavoriteToggle, onBack }: { request: DbRequest; quote: DbQuote; service: ServiceRecord; role: AccountType; clientId: string; onFavoriteToggle: (professionalId: string, favorite: boolean) => Promise<boolean>; onBack: () => void }) {
  const [liveService, setLiveService] = useState(service)
  const [confirmationCode, setConfirmationCode] = useState<string | null>(null)
  const [codeError, setCodeError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [evaluationOpen, setEvaluationOpen] = useState(false)
  const [evaluationNote, setEvaluationNote] = useState(5)
  const [evaluationComment, setEvaluationComment] = useState('')
  const [evaluationBusy, setEvaluationBusy] = useState(false)
  const [evaluationError, setEvaluationError] = useState<string | null>(null)
  const [reviewChecked, setReviewChecked] = useState(false)
  const [reviewExists, setReviewExists] = useState(false)
  const [reviewSuccess, setReviewSuccess] = useState(false)
  const [favoriteSaved, setFavoriteSaved] = useState(false)
  const [favoriteBusy, setFavoriteBusy] = useState(false)
  const [favoriteError, setFavoriteError] = useState<string | null>(null)
  const [favoriteConfirmOpen, setFavoriteConfirmOpen] = useState(false)
  const [supportCase, setSupportCase] = useState<SupportCase | null>(null)
  const [supportOpen, setSupportOpen] = useState(false)
  const [supportSubject, setSupportSubject] = useState('')
  const [supportDetails, setSupportDetails] = useState('')
  const [supportBusy, setSupportBusy] = useState(false)
  const [supportCancelOpen, setSupportCancelOpen] = useState(false)
  const [supportCancelBusy, setSupportCancelBusy] = useState(false)
  const [supportError, setSupportError] = useState<string | null>(null)
  const [supportSuccess, setSupportSuccess] = useState<string | null>(null)
  const professionalName = quote.profissionais?.profiles?.nome ?? 'Profissional'

  const refreshStatus = async () => {
    setRefreshing(true)
    try {
      const latestService = await loadServiceForRequest(request.id)
      if (latestService) setLiveService(latestService)
    } catch (error) {
      setCodeError(error instanceof Error ? error.message : 'Não foi possível atualizar o serviço.')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let active = true
    if (role === 'cliente' && ['agendado', 'em_execucao', 'aguardando_confirmacao'].includes(liveService.status)) {
      getClientConfirmationCode(liveService.id)
        .then((value) => { if (active) setConfirmationCode(value) })
        .catch((error: unknown) => { if (active) setCodeError(error instanceof Error ? error.message : 'Não foi possível carregar o código.') })
    } else {
      setConfirmationCode(null)
      setCodeError(null)
    }
    return () => { active = false }
  }, [role, liveService.id, liveService.status])

  useEffect(() => {
    if (liveService.status === 'concluido') return
    let active = true
    const timer = window.setInterval(() => {
      loadServiceForRequest(request.id)
        .then((latestService) => { if (active && latestService) setLiveService(latestService) })
        .catch((error: unknown) => { if (active) setCodeError(error instanceof Error ? error.message : 'Não foi possível atualizar o serviço.') })
    }, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [request.id, liveService.status])

  useEffect(() => {
    const channel = supabase
      .channel(`servico-${liveService.id}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'servicos',
        filter: `id=eq.${liveService.id}`,
      }, (payload) => {
        const updated = payload.new as Partial<ServiceRecord>
        setLiveService((current) => ({
          ...current,
          status: updated.status ?? current.status,
          data_conclusao: updated.data_conclusao ?? current.data_conclusao,
        }))
      })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [liveService.id])

  useEffect(() => {
    if (liveService.status !== 'concluido') return
    let active = true
    getMyReviewForService(liveService.id)
      .then((review) => {
        if (!active) return
        setReviewExists(Boolean(review))
        setEvaluationNote(review?.nota ?? 5)
        setEvaluationComment(review?.comentario ?? '')
        setReviewChecked(true)
        if (role === 'cliente' && !review) setEvaluationOpen(true)
      })
      .catch((error: unknown) => {
        if (active) {
          setEvaluationError(error instanceof Error ? error.message : 'Não foi possível verificar a avaliação.')
          setReviewChecked(true)
        }
      })
    return () => { active = false }
  }, [role, liveService.id, liveService.status])

  useEffect(() => {
    if (role !== 'cliente' || liveService.status !== 'concluido') return
    let active = true
    listClientFavoriteProfessionalIds(clientId)
      .then((ids) => { if (active) setFavoriteSaved(ids.includes(quote.profissional_id)) })
      .catch((error: unknown) => { if (active) setFavoriteError(error instanceof Error ? error.message : 'Não foi possível consultar seus favoritos.') })
    return () => { active = false }
  }, [role, clientId, quote.profissional_id, liveService.status])

  useEffect(() => {
    let active = true
    getLatestSupportCase(request.id)
      .then((ticket) => { if (active) setSupportCase(ticket) })
      .catch((error: unknown) => { if (active) setSupportError(error instanceof Error ? error.message : 'Não foi possível carregar o chamado.') })
    return () => { active = false }
  }, [request.id])

  const toggleFavorite = async () => {
    setFavoriteBusy(true)
    setFavoriteError(null)
    try {
      const saved = await onFavoriteToggle(quote.profissional_id, !favoriteSaved)
      if (saved) {
        setFavoriteSaved(!favoriteSaved)
        setFavoriteConfirmOpen(false)
        toast.success(favoriteSaved ? 'Profissional removido dos favoritos.' : 'Profissional adicionado aos favoritos.')
      } else {
        const message = 'Não foi possível atualizar seus favoritos. Tente novamente.'
        setFavoriteError(message)
        toast.error(message)
      }
    } finally {
      setFavoriteBusy(false)
    }
  }

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setEvaluationBusy(true)
    setEvaluationError(null)
    try {
      await criarAvaliacao(liveService.id, quote.profissional_id, evaluationNote, evaluationComment)
      setReviewExists(true)
      setReviewSuccess(true)
      setEvaluationOpen(false)
    } catch (error) {
      setEvaluationError(error instanceof Error ? error.message : 'Não foi possível enviar sua avaliação.')
    } finally {
      setEvaluationBusy(false)
    }
  }

  const submitSupportCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSupportBusy(true)
    setSupportError(null)
    try {
      const caseId = await abrirChamadoSuporte(request.id, supportSubject, supportDetails)
      const createdCase: SupportCase = {
        id: caseId,
        pedido_id: request.id,
        solicitante_id: clientId,
        assunto: supportSubject.trim(),
        detalhes: supportDetails.trim(),
        status: 'aberto',
        created_at: new Date().toISOString(),
        resolvido_at: null,
        cancelado_at: null,
      }
      setSupportCase(createdCase)
      setSupportSuccess('Chamado aberto e vinculado ao pedido. O outro participante foi notificado.')
      toast.success('Chamado de suporte aberto.')
      setSupportOpen(false)
      setSupportSubject('')
      setSupportDetails('')
      void getLatestSupportCase(request.id).then((latest) => { if (latest) setSupportCase(latest) }).catch(() => undefined)
    } catch (error) {
      setSupportError(error instanceof Error ? error.message : 'Não foi possível abrir o chamado. Tente novamente.')
    } finally {
      setSupportBusy(false)
    }
  }

  const confirmCancelSupportCase = async () => {
    if (!supportCase) return
    setSupportCancelBusy(true)
    setSupportError(null)
    try {
      const canceled = await cancelarChamadoSuporte(supportCase.id)
      if (!canceled) throw new Error('Não foi possível cancelar o chamado.')
      setSupportCase({ ...supportCase, status: 'cancelado', cancelado_at: new Date().toISOString() })
      setSupportCancelOpen(false)
      setSupportSuccess('Chamado cancelado. O status do serviço foi atualizado.')
      toast.success('Chamado cancelado.')
      void getLatestSupportCase(request.id).then((latest) => { if (latest) setSupportCase(latest) }).catch(() => undefined)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível cancelar o chamado.'
      setSupportError(message)
      toast.error(message)
    } finally {
      setSupportCancelBusy(false)
    }
  }

  const statusLabel = ({ agendado: 'Agendado', em_execucao: 'Em execução', aguardando_confirmacao: 'Aguardando confirmação por PIN', concluido: 'Concluído' } as Record<string, string>)[liveService.status] ?? liveService.status.replaceAll('_', ' ')
  const timelineSteps = [
    { id: 'pedido', title: 'Pedido criado (aberto)', detail: formatBrazilLocation(request.cidade, request.estado) || 'Pedido registrado no ObraFácil.', done: true, active: false },
    { id: 'agendado', title: 'Orçamento aceito / agendado', detail: `Prazo combinado: ${quote.prazo}.`, done: true, active: false },
    { id: 'execucao', title: 'Serviço em execução', detail: 'O profissional registrou o início do trabalho.', done: ['aguardando_confirmacao', 'concluido'].includes(liveService.status), active: liveService.status === 'em_execucao' },
    { id: 'concluido', title: 'Concluído com PIN de segurança', detail: liveService.status === 'concluido' ? 'PIN validado pelo profissional.' : 'O cliente confere o serviço antes de compartilhar o PIN.', done: liveService.status === 'concluido', active: liveService.status === 'aguardando_confirmacao' },
    { id: 'avaliacao', title: 'Avaliação registrada', detail: reviewExists ? 'Obrigado por avaliar o serviço.' : role === 'cliente' ? 'A avaliação pode ser enviada após a conclusão.' : 'Aguardando a avaliação do cliente.', done: reviewExists, active: liveService.status === 'concluido' && !reviewExists },
  ]
  const showClientPin = role === 'cliente' && ['agendado', 'em_execucao', 'aguardando_confirmacao'].includes(liveService.status)
  const canOpenSupport = ['agendado', 'em_execucao', 'aguardando_confirmacao'].includes(liveService.status) && (!supportCase || supportCase.status === 'resolvido' || supportCase.status === 'cancelado')
  return <main className="min-h-screen bg-surface text-ink"><ConfirmActionDialog open={favoriteConfirmOpen} onOpenChange={setFavoriteConfirmOpen} title={favoriteSaved ? 'Remover dos favoritos?' : 'Adicionar aos favoritos?'} description={`Deseja ${favoriteSaved ? 'remover' : 'adicionar'} ${professionalName} ${favoriteSaved ? 'da' : 'à'} sua lista de profissionais frequentes?`} confirmLabel={favoriteSaved ? 'Remover favorito' : 'Adicionar favorito'} busyLabel="Atualizando favoritos..." busy={favoriteBusy} danger={favoriteSaved} onConfirm={toggleFavorite} /><ConfirmActionDialog open={supportCancelOpen} onOpenChange={setSupportCancelOpen} title="Cancelar chamado?" description="O chamado será encerrado, o outro participante será avisado e o pedido voltará ao status atual do serviço." confirmLabel="Cancelar chamado" busyLabel="Cancelando chamado..." busy={supportCancelBusy} danger onConfirm={confirmCancelSupportCase} /><div className="mx-auto max-w-2xl pb-10"><AppHeader onBack={onBack} label="Acompanhar serviço" /><section className="px-5 sm:px-8"><div className="flex items-center justify-between gap-3"><Pill tone={supportCase?.status === 'aberto' || supportCase?.status === 'em_analise' ? 'orange' : liveService.status === 'concluido' ? 'green' : 'orange'}>{supportCase?.status === 'aberto' ? 'Disputa aberta' : supportCase?.status === 'em_analise' ? 'Em análise' : statusLabel}</Pill><button onClick={() => void refreshStatus()} disabled={refreshing} className="text-sm font-semibold text-brand disabled:opacity-50">{refreshing ? 'Atualizando...' : 'Atualizar status'}</button></div><h1 className="mt-4 font-sora text-2xl font-bold">{categoryName(request.categoria)}</h1><p className="mt-2 text-sm text-ink-2">{professionalName} · {formatMoney(Number(quote.valor))} · {formatBrazilLocation(request.cidade, request.estado)}</p>{quote.valor_hora != null && <p className="mt-2 text-xs text-ink-3">{formatMoney(Number(quote.valor_hora))}/h × {quote.horas_estimadas ?? 0} h · materiais {formatMoney(Number(quote.custo_materiais ?? 0))} · deslocamento {formatMoney(Number(quote.custo_deslocamento ?? 0))}</p>}{liveService.data_agendamento && <p className="mt-2 text-xs font-medium text-sky-200">Agendado para {new Date(liveService.data_agendamento).toLocaleString('pt-BR')}</p>}<article className="service-status-card mt-7"><div className="flex items-center gap-3"><span className={`icon-box ${liveService.status === 'concluido' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-brand/15 text-brand'}`}>{liveService.status === 'concluido' ? <Check size={22} /> : <ShieldCheck size={22} />}</span><div><h2 className="font-sora font-bold">{statusLabel}</h2><p className="mt-1 text-sm text-ink-2">{role === 'cliente' ? 'Acompanhe as atualizações do profissional.' : 'O status é atualizado pelo painel de trabalho.'}</p></div></div></article>{supportCase && <article className="mt-5 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><LifeBuoy className="text-amber-300" size={18} /> Chamado #{supportCase.id.slice(0, 8)}</h2><Pill tone={supportCase.status === 'resolvido' ? 'green' : supportCase.status === 'cancelado' ? 'neutral' : 'orange'}>{supportCase.status.replaceAll('_', ' ')}</Pill></div><p className="mt-2 text-sm font-semibold">{supportCase.assunto}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-ink-2">{supportCase.detalhes}</p><time className="mt-2 block text-xs text-ink-3">Aberto em {new Date(supportCase.created_at).toLocaleString('pt-BR')}</time>{supportCase.solicitante_id === clientId && ['aberto', 'em_analise'].includes(supportCase.status) && <button type="button" onClick={() => setSupportCancelOpen(true)} className="mt-3 text-sm font-semibold text-amber-200 underline underline-offset-4">Cancelar chamado</button>}</article>}{supportSuccess && <p role="status" className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-100">{supportSuccess}</p>}{supportError && !supportOpen && <p role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{supportError}</p>}{canOpenSupport && <button type="button" onClick={() => { setSupportError(null); setSupportSuccess(null); setSupportOpen(true) }} className="secondary-button mt-4 min-h-11 w-full border-amber-400/30 text-amber-200"><LifeBuoy size={17} /> Abrir chamado de suporte/disputa</button>}<ol className="service-timeline mt-6">{timelineSteps.map((step, index) => <li key={step.id} className={step.done ? 'done' : step.active ? 'active' : ''}><span>{step.done ? <Check size={14} /> : index + 1}</span><div><strong>{step.title}</strong><small>{step.detail}</small></div></li>)}</ol>{showClientPin && <div className="confirmation-card mt-7"><p className="text-xs font-semibold uppercase tracking-wider text-orange-200">PIN de confirmação do serviço</p>{confirmationCode ? <strong aria-label="PIN de confirmação">{confirmationCode}</strong> : <p className="mt-2">{codeError ?? 'Carregando código...'}</p>}<p>Compartilhe este PIN com o profissional somente depois de conferir o serviço realizado.</p></div>}{liveService.status === 'concluido' && <div className="mt-7 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm leading-6 text-emerald-100"><Check className="mr-2 inline" size={17} /> Serviço concluído e confirmado.</div>}{role === 'cliente' && liveService.status === 'concluido' && <div className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] p-4 backdrop-blur-xl"><p className="font-semibold text-amber-100">Profissional frequente</p><p className="mt-1 text-sm text-ink-2">Salve {professionalName} para direcionar seus próximos pedidos.</p><button disabled={favoriteBusy} onClick={() => setFavoriteConfirmOpen(true)} className="secondary-button mt-3 min-h-10 w-full border-amber-400/20 text-amber-200 disabled:opacity-60">{favoriteBusy ? 'Salvando...' : favoriteSaved ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} <Star size={16} fill={favoriteSaved ? 'currentColor' : 'none'} /></button>{favoriteError && <p role="alert" className="mt-3 text-sm text-red-200">{favoriteError}</p>}</div>}{role === 'cliente' && liveService.status === 'concluido' && reviewChecked && !reviewExists && <button onClick={() => setEvaluationOpen(true)} className="primary-button mt-4 w-full">Avaliar profissional <Star size={17} fill="currentColor" /></button>}{role === 'cliente' && liveService.status === 'concluido' && reviewSuccess && <p role="status" className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-100">Obrigado pela avaliação. Sua nota já foi atualizada no perfil profissional.</p>}{role === 'cliente' && liveService.status === 'concluido' && reviewChecked && reviewExists && !reviewSuccess && <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-ink-2">Este serviço já recebeu sua avaliação. Obrigado pelo retorno.</p>}{evaluationError && !evaluationOpen && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{evaluationError}</p>}<div className="mt-7 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">O app ainda não processa pagamentos nem retém valores. Combine o pagamento diretamente.</div></section></div>{supportOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4"><form onSubmit={(event) => void submitSupportCase(event)} className="w-full max-w-lg rounded-2xl border border-white/10 bg-surface-2 p-5 text-ink shadow-2xl sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">SUPORTE OBRAFÁCIL</p><h2 className="mt-2 font-sora text-xl font-bold">Abrir chamado / disputa</h2><p className="mt-2 text-sm leading-6 text-ink-2">O pedido será marcado em disputa e o outro participante receberá uma notificação.</p></div><button type="button" onClick={() => setSupportOpen(false)} disabled={supportBusy} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar chamado"><X size={18} /></button></div><label className="mt-5 block"><span className="field-label">Assunto</span><select required value={supportSubject} onChange={(event) => setSupportSubject(event.target.value)} className="form-control mt-2"><option value="">Selecione o motivo</option><option>Serviço não realizado</option><option>Problema de segurança</option><option>Escopo ou orçamento divergente</option><option>Cobrança ou pagamento suspeito</option><option>Outro problema</option></select></label><label className="mt-4 block"><span className="field-label">O que aconteceu?</span><textarea required minLength={10} maxLength={2000} value={supportDetails} onChange={(event) => setSupportDetails(event.target.value)} className="form-control mt-2 min-h-28 resize-y" placeholder="Descreva os fatos e quando ocorreram." /><small className="mt-1 block text-right text-ink-3">{supportDetails.length}/2000</small></label><p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">Um chamado aberto por vez para cada pedido. Não inclua senhas, códigos bancários ou dados de cartão.</p>{supportError && <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{supportError}</p>}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setSupportOpen(false)} disabled={supportBusy} className="secondary-button min-h-10 text-sm">Cancelar</button><button disabled={supportBusy || !supportSubject || supportDetails.trim().length < 10} className="primary-button min-h-10 text-sm disabled:opacity-50">{supportBusy ? 'Enviando chamado...' : 'Abrir chamado'} <LifeBuoy size={16} /></button></div></form></div>}{evaluationOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4"><form onSubmit={(event) => void submitReview(event)} className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-2 p-5 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">SERVIÇO CONCLUÍDO</p><h2 className="mt-2 font-sora text-xl font-bold">Como foi o serviço?</h2><p className="mt-2 text-sm text-ink-2">Sua avaliação ajuda outras pessoas e atualiza a nota de {professionalName}.</p></div><button type="button" onClick={() => setEvaluationOpen(false)} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar avaliação"><X size={18} /></button></div><fieldset className="mt-5"><legend className="field-label">Sua nota</legend><div className="mt-2 flex gap-2">{[1, 2, 3, 4, 5].map((rating) => <button type="button" key={rating} onClick={() => setEvaluationNote(rating)} aria-label={`${rating} ${rating === 1 ? 'estrela' : 'estrelas'}`} aria-pressed={evaluationNote === rating} className={`rounded-xl p-2 transition ${evaluationNote >= rating ? 'text-amber-300' : 'text-ink-3'}`}><Star size={30} fill={evaluationNote >= rating ? 'currentColor' : 'none'} /></button>)}</div></fieldset><label className="mt-4 block"><span className="field-label">Depoimento (opcional)</span><textarea maxLength={2000} value={evaluationComment} onChange={(event) => setEvaluationComment(event.target.value)} className="form-control mt-2 min-h-24 resize-y" placeholder="Conte como foi sua experiência." /><small className="mt-1 block text-right text-ink-3">{evaluationComment.length}/2000</small></label>{evaluationError && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{evaluationError}</p>}<button disabled={evaluationBusy} className="primary-button mt-5 w-full disabled:opacity-60">{evaluationBusy ? 'Enviando...' : 'Enviar avaliação'} <Check size={16} /></button></form></div>}</main>
}

type ProfileUpdateInput = { nome: string; telefone: string; estado: string; cidade: string; categorias?: ServiceCategory[]; descricao?: string; areasAtendimento?: ProfessionalServiceArea[] }

function ProfileScreen({ profile, professional, email, onBack, onSignOut, onSave }: { profile: Profile; professional: DbProfessional | null; email: string; onBack: () => void; onSignOut: () => void; onSave: (input: ProfileUpdateInput) => Promise<Profile> }) {
  const { categories: categoryOptions } = useServiceCategories()
  const categories = buildCategoryCards(categoryOptions)
  const [name, setName] = useState(profile.nome ?? '')
  const [phone, setPhone] = useState(profile.telefone ?? '')
  const [state, setState] = useState(profile.estado ?? '')
  const [city, setCity] = useState(profile.cidade ?? '')
  const [selectedCategories, setSelectedCategories] = useState<ServiceCategory[]>(professional?.categorias ?? (professional?.categoria ? [professional.categoria] : ['encanador']))
  const [description, setDescription] = useState(professional?.descricao ?? '')
  const [serviceAreas, setServiceAreas] = useState<ProfessionalServiceArea[]>([])
  const [serviceAreaState, setServiceAreaState] = useState('')
  const [serviceAreaCity, setServiceAreaCity] = useState('')
  const [serviceAreasAvailable, setServiceAreasAvailable] = useState(false)
  const [serviceAreasLoading, setServiceAreasLoading] = useState(profile.tipo === 'profissional')
  const [serviceAreasDirty, setServiceAreasDirty] = useState(false)
  const [serviceAreasError, setServiceAreasError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (profile.tipo !== 'profissional') return
    let active = true
    listProfessionalServiceAreas()
      .then((areas) => {
        if (!active) return
        setServiceAreas(areas)
        setServiceAreasAvailable(true)
        setServiceAreasError(null)
      })
      .catch(() => {
        if (!active) return
        setServiceAreasAvailable(false)
        setServiceAreasError('A configuração de cobertura ainda não foi instalada no Supabase.')
      })
      .finally(() => { if (active) setServiceAreasLoading(false) })
    return () => { active = false }
  }, [profile.id, profile.tipo])

  const addServiceArea = () => {
    const cityName = serviceAreaCity.trim()
    if (!serviceAreaState || cityName.length < 2) {
      toast.error('Selecione a UF e informe o município que você atende.')
      return
    }
    if (serviceAreas.length >= 30) {
      toast.error('Você pode cadastrar até 30 municípios.')
      return
    }
    const exists = serviceAreas.some((area) => area.estado === serviceAreaState && area.cidade.toLocaleLowerCase('pt-BR') === cityName.toLocaleLowerCase('pt-BR'))
    if (exists) {
      toast.error('Esse município já está na sua área de atendimento.')
      return
    }
    setServiceAreas((current) => [...current, { estado: serviceAreaState, cidade: cityName }].sort((first, second) => first.estado.localeCompare(second.estado) || first.cidade.localeCompare(second.cidade, 'pt-BR')))
    setServiceAreaCity('')
    setServiceAreasDirty(true)
  }

  const removeServiceArea = (areaToRemove: ProfessionalServiceArea) => {
    setServiceAreas((current) => current.filter((area) => area.estado !== areaToRemove.estado || area.cidade !== areaToRemove.cidade))
    setServiceAreasDirty(true)
  }

  const submitProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSaveConfirmOpen(true)
  }

  const confirmProfileSave = async () => {
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await onSave({
        nome: name.trim(),
        telefone: phone.trim(),
        estado: state,
        cidade: city.trim(),
        ...(profile.tipo === 'profissional' ? { categorias: selectedCategories, descricao: description.trim() } : {}),
        ...(profile.tipo === 'profissional' && serviceAreasDirty ? { areasAtendimento: serviceAreas } : {}),
      })
      setServiceAreasDirty(false)
      setSuccess('Perfil atualizado.')
      toast.success('Configurações salvas com sucesso.')
      setSaveConfirmOpen(false)
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Não foi possível salvar seu perfil.'
      setError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return <main className="min-h-screen bg-surface text-ink"><ConfirmActionDialog open={saveConfirmOpen} onOpenChange={setSaveConfirmOpen} title="Salvar estas configurações?" description="Suas alterações de perfil e localização ficarão visíveis no ObraFácil e poderão ser usadas para encontrar profissionais da sua região." confirmLabel="Salvar alterações" busyLabel="Salvando configurações..." busy={saving} onConfirm={confirmProfileSave} /><div className="mx-auto max-w-2xl pb-10"><AppHeader onBack={onBack} label="Meu perfil" /><section className="px-5 sm:px-8">
    <form onSubmit={submitProfile} className="request-card"><p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Dados da conta</p><h1 className="mt-2 font-sora text-xl font-bold">{profile.nome ?? 'Seu perfil'}</h1><p className="mt-2 text-sm text-ink-2">{email}</p>
      <label className="mt-5 block"><span className="field-label">Nome</span><input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="form-control mt-2" /></label>
      <label className="mt-4 block"><span className="field-label">Telefone</span><input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="form-control mt-2" /></label>
      <BrazilLocationFields prefix="profile" className="mt-4" state={state} city={city} onStateChange={(nextState) => { setState(nextState); setCity('') }} onCityChange={setCity} />
      {profile.tipo === 'profissional' && <><fieldset className="mt-4"><legend className="field-label">Especialidades <span className="font-normal text-ink-3">(até 10)</span></legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{categories.map((item) => <label key={item.value} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${selectedCategories.includes(item.value) ? 'border-brand/50 bg-brand/10' : 'border-white/10 bg-white/[0.03]'}`}><input type="checkbox" checked={selectedCategories.includes(item.value)} disabled={!selectedCategories.includes(item.value) && selectedCategories.length >= 10} onChange={(event) => setSelectedCategories((current) => event.target.checked ? [...current, item.value] : current.filter((value) => value !== item.value))} className="accent-orange-500" /><span>{item.name}</span></label>)}</div>{selectedCategories.length === 0 && <small className="mt-2 block text-amber-200">Selecione pelo menos uma especialidade.</small>}</fieldset>
      <fieldset className="mt-5 rounded-2xl border border-white/10 bg-white/[0.025] p-4"><legend className="px-1 text-sm font-semibold">Municípios onde você atende</legend><p className="text-xs leading-5 text-ink-2">Cadastre até 30 cidades. Você receberá pedidos abertos apenas das categorias e municípios que atende. Se deixar a lista vazia, vale a cidade do seu perfil.</p>
        {serviceAreasLoading && <p className="mt-3 text-xs text-ink-3">Carregando sua cobertura…</p>}
        {serviceAreasError && <p role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">{serviceAreasError} Seus dados atuais continuam usando a cidade e a UF do perfil.</p>}
        {serviceAreasAvailable && <><BrazilLocationFields required={false} prefix="coverage" className="mt-4" state={serviceAreaState} city={serviceAreaCity} onStateChange={(nextState) => { setServiceAreaState(nextState); setServiceAreaCity('') }} onCityChange={setServiceAreaCity} /><button type="button" onClick={addServiceArea} disabled={serviceAreasLoading || serviceAreas.length >= 30} className="secondary-button mt-3 min-h-10 w-full text-sm disabled:opacity-50"><Plus size={16} /> Adicionar município</button><ul className="mt-3 flex flex-wrap gap-2">{serviceAreas.map((area) => <li key={`${area.estado}-${area.cidade}`} className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand/10 py-1 pl-3 pr-1.5 text-xs text-orange-100"><span>{area.cidade} · {area.estado}</span><button type="button" onClick={() => removeServiceArea(area)} aria-label={`Remover ${area.cidade} ${area.estado}`} className="rounded-full p-1 text-orange-100/75 hover:bg-brand/20 hover:text-white"><X size={13} /></button></li>)}</ul><p className="mt-2 text-right text-xs text-ink-3">{serviceAreas.length}/30 municípios</p></>}
      </fieldset><label className="mt-4 block"><span className="field-label">Apresentação profissional</span><textarea maxLength={800} value={description} onChange={(event) => setDescription(event.target.value)} className="form-control mt-2 min-h-28 resize-y" placeholder="Conte sua experiência e os serviços que oferece." /><small className="mt-1 block text-right text-ink-3">{description.length}/800</small></label></>}
      <div className="mt-5 grid gap-3 border-t border-white/5 pt-4 sm:grid-cols-2"><div><small className="text-ink-3">Tipo de conta</small><p className="mt-1 font-semibold">{profile.tipo === 'cliente' ? 'Cliente' : 'Profissional'}</p></div><div><small className="text-ink-3">E-mail</small><p className="mt-1 break-all font-semibold">{email}</p></div></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}{success && <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200">{success}</p>}
      <button disabled={saving || (profile.tipo === 'profissional' && selectedCategories.length === 0)} className="primary-button mt-5 w-full disabled:opacity-50">{saving ? 'Salvando...' : 'Salvar alterações'}</button>
    </form>
    <button onClick={onSignOut} className="secondary-button mt-5 w-full">Sair da conta</button>
  </section></div></main>
}
function MessagesScreen({ userId, accountType, professionalId, onBack }: { userId: string; accountType: AccountType; professionalId?: string; onBack: () => void }) {
  const [conversations, setConversations] = useState<ConversationRequest[]>([])
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null)
  const [messages, setMessages] = useState<RequestMessage[]>([])
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [recordingAudio, setRecordingAudio] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportDetails, setReportDetails] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)
  const [reportSuccess, setReportSuccess] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioStopTimerRef = useRef<number | null>(null)
  const activeRequest = conversations.find((request) => request.conversationId === activeRequestId) ?? null

  useEffect(() => {
    let active = true
    setLoading(true)
    listConversationRequests(userId, accountType, professionalId)
      .then((items) => { if (active) setConversations(items) })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as conversas.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userId, accountType, professionalId])

  useEffect(() => {
    if (!activeRequest) return
    let active = true
    const refresh = async () => {
      try {
        const items = await listMessages(activeRequest.id, activeRequest.profissional_id)
        if (active) { setMessages(items); setError(null) }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as mensagens.')
      }
    }
    setMessages([])
    void refresh()
    const timer = window.setInterval(() => void refresh(), 8000)
    const channel = supabase
      .channel(`mensagens-${activeRequest.conversationId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'mensagens',
        filter: `pedido_id=eq.${activeRequest.id}`,
      }, (payload) => {
        const message = payload.new as RequestMessage & { profissional_id: string }
        if (message.profissional_id === activeRequest.profissional_id) void refresh()
      })
      .subscribe()
    return () => { active = false; window.clearInterval(timer); void supabase.removeChannel(channel) }
  }, [activeRequest])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages])

  useEffect(() => () => {
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
    if (audioStopTimerRef.current !== null) window.clearTimeout(audioStopTimerRef.current)
  }, [])

  const startAudioRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este navegador não permite gravar áudio. Você ainda pode anexar um arquivo de áudio.')
      return
    }
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const preferredType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : ''
      const recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined)
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onstop = () => {
        const type = recorder.mimeType.split(';')[0] || 'audio/webm'
        const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm'
        const file = new File(chunks, `audio-${Date.now()}.${extension}`, { type })
        stream.getTracks().forEach((track) => track.stop())
        if (audioStopTimerRef.current !== null) window.clearTimeout(audioStopTimerRef.current)
        audioStopTimerRef.current = null
        mediaRecorderRef.current = null
        setRecordingAudio(false)
        try { validateChatAttachment(file); setAttachment(file) } catch (recordError) {
          setError(recordError instanceof Error ? recordError.message : 'A gravação ficou grande demais.')
        }
      }
      mediaRecorderRef.current = recorder
      recorder.start()
      setRecordingAudio(true)
      audioStopTimerRef.current = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, 60_000)
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : 'Não foi possível acessar o microfone.')
    }
  }

  const stopAudioRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
  }

  const submitMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeRequest || (!draft.trim() && !attachment)) return
    if (attachment) {
      try { validateChatAttachment(attachment) } catch (validationError) {
        setError(validationError instanceof Error ? validationError.message : 'Confira o anexo escolhido.')
        return
      }
    }
    setSending(true)
    setError(null)
    try {
      const created = await sendMessage(activeRequest.id, activeRequest.profissional_id, userId, draft, attachment)
      setMessages((current) => [...current, created])
      setDraft('')
      setAttachment(null)
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Não foi possível enviar a mensagem.')
    } finally {
      setSending(false)
    }
  }

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeRequest?.counterpartUserId) {
      setReportError('Não foi possível identificar o perfil relacionado a esta conversa.')
      return
    }
    setReportBusy(true)
    setReportError(null)
    try {
      const reportContext = `Contexto da denúncia: pedido ${activeRequest.id}; categoria ${categoryName(activeRequest.categoria)}`
      const reportContent = [reportContext, reportDetails.trim()].filter(Boolean).join('\n\n').slice(0, 2000)
      await enviarDenuncia(activeRequest.counterpartUserId, reportReason, reportContent)
      setReportOpen(false)
      setReportReason('')
      setReportDetails('')
      setReportSuccess('Denúncia enviada. A equipe ObraFácil poderá analisá-la.')
    } catch (reportSubmitError) {
      setReportError(reportSubmitError instanceof Error ? reportSubmitError.message : 'Não foi possível enviar a denúncia.')
    } finally {
      setReportBusy(false)
    }
  }

  return <main className="min-h-screen bg-surface text-ink"><div className="mx-auto max-w-5xl pb-10"><AppHeader onBack={activeRequest ? () => setActiveRequestId(null) : onBack} label={activeRequest ? 'Conversa' : 'Mensagens'} /><section className="px-5 sm:px-8">
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {loading ? <p className="request-card text-sm text-ink-2">Carregando conversas...</p> : activeRequest ? <div className="request-card flex min-h-[70vh] flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4"><div className="min-w-0"><p className="text-xs uppercase tracking-wider text-ink-3">{categoryName(activeRequest.categoria)} · {activeRequest.counterpartName}</p><h1 className="mt-1 font-sora font-bold">{activeRequest.descricao}</h1></div><button type="button" disabled={!activeRequest.counterpartUserId} onClick={() => { setReportError(null); setReportOpen(true) }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-400/15 disabled:opacity-50"><Flag size={15} /> Denunciar</button></div>
      <aside role="note" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">⚠️ Aviso de Segurança ObraFácil: Nunca realize pagamentos antecipados sem antes vistoriar o local ou o início dos serviços. O ObraFácil não solicita PIX ou senhas via chat privado.</aside>
      {reportSuccess && <p role="status" className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-100">{reportSuccess}</p>}
      <div className="flex-1 space-y-3 overflow-y-auto py-5" aria-live="polite">{messages.length === 0 ? <p className="py-8 text-center text-sm text-ink-3">Comece a conversa sobre este pedido.</p> : messages.map((message) => <div key={message.id} className={`flex ${message.remetente_id === userId ? 'justify-end' : 'justify-start'}`}><article className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${message.remetente_id === userId ? 'bg-brand text-white' : 'border border-white/10 bg-white/5 text-ink-2'}`}>{message.conteudo && <p className="whitespace-pre-wrap break-words">{message.conteudo}</p>}{message.anexo_path && <ChatAttachment message={message} /> }<time className="mt-2 block text-right text-[10px] opacity-70">{new Date(message.created_at).toLocaleString('pt-BR')}</time></article></div>)}<div ref={endRef} /></div>
      <form onSubmit={submitMessage} className="border-t border-white/10 pt-4"><div className="flex gap-2"><button type="button" onClick={() => recordingAudio ? stopAudioRecording() : void startAudioRecording()} disabled={sending || Boolean(attachment)} className={`touch-button inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border px-3 ${recordingAudio ? 'border-red-400/30 bg-red-500/15 text-red-200 animate-pulse' : 'border-white/10 bg-white/5 text-ink-2'}`} aria-label={recordingAudio ? 'Parar gravação' : 'Gravar áudio'}>{recordingAudio ? <Square size={17} /> : <Mic size={18} />}</button><label className="sr-only" htmlFor="chat-message">Mensagem</label><input id="chat-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder="Escreva sua mensagem..." className="form-control min-w-0 flex-1" /><label className="touch-button inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 text-ink-2 hover:bg-white/10" aria-label="Anexar foto, áudio ou vídeo"><Paperclip size={18} /><input type="file" disabled={recordingAudio} accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm,video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(event) => { const file = event.currentTarget.files?.[0] ?? null; if (!file) return; try { validateChatAttachment(file); setAttachment(file); setError(null) } catch (validationError) { setError(validationError instanceof Error ? validationError.message : 'Confira o anexo escolhido.'); setAttachment(null) } event.currentTarget.value = '' }} /></label><button disabled={sending || recordingAudio || (!draft.trim() && !attachment)} className="primary-button min-h-11 shrink-0 px-4 disabled:opacity-50" aria-label="Enviar mensagem">{sending ? '...' : <Send size={18} />}</button></div>{attachment && <div className="mt-2 flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs text-ink-2"><span className="truncate">{attachment.name} · {(attachment.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" onClick={() => setAttachment(null)} className="ml-3 font-semibold text-red-200">Remover</button></div>}<p className="mt-2 text-[11px] leading-5 text-ink-3">Grave um áudio de até 60 segundos ou anexe foto, áudio ou vídeo de até 6 MB. Os arquivos são privados e acessíveis apenas aos participantes desta conversa.</p></form>
      {reportOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4"><form onSubmit={(event) => void submitReport(event)} className="w-full max-w-lg rounded-2xl border border-white/10 bg-surface-2 p-5 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="step-label">SEGURANÇA OBRAFÁCIL</p><h2 className="mt-2 font-sora text-xl font-bold">Denunciar perfil/orçamento</h2><p className="mt-2 text-sm leading-6 text-ink-2">A denúncia será vinculada a {activeRequest.counterpartName} e ao contexto do pedido desta conversa. Envie somente informações verdadeiras.</p></div><button type="button" onClick={() => setReportOpen(false)} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar denúncia"><X size={18} /></button></div><label className="mt-5 block"><span className="field-label">Motivo</span><select required value={reportReason} onChange={(event) => setReportReason(event.target.value)} className="form-control mt-2"><option value="">Selecione um motivo</option><option>Suspeita de golpe ou fraude</option><option>Pedido de pagamento antecipado</option><option>Orçamento enganoso ou suspeito</option><option>Assédio ou comportamento inadequado</option><option>Outro</option></select></label><label className="mt-4 block"><span className="field-label">Detalhes para a equipe</span><textarea maxLength={2000} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} className="form-control mt-2 min-h-28 resize-y" placeholder="Descreva o que aconteceu. Não inclua senhas ou dados bancários." /><small className="mt-1 block text-right text-ink-3">{reportDetails.length}/2000</small></label>{reportError && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{reportError}</p>}<button disabled={reportBusy || !reportReason} className="primary-button mt-5 w-full disabled:opacity-60">{reportBusy ? 'Enviando...' : 'Enviar denúncia'} <Flag size={16} /></button></form></div>}
    </div> : conversations.length === 0 ? <div className="request-card mt-3 text-center"><MessageCircle className="mx-auto text-brand" size={28} /><h1 className="mt-4 font-sora text-lg font-bold">Ainda não há conversas</h1><p className="mt-2 text-sm leading-6 text-ink-2">As conversas aparecem quando um profissional envia um orçamento para seu pedido.</p></div> : <div className="grid gap-3 sm:grid-cols-2">{conversations.map((request) => <button key={request.conversationId} onClick={() => setActiveRequestId(request.conversationId)} className="request-card text-left transition hover:border-brand/40"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-ink-3">{request.counterpartName} · {categoryName(request.categoria)}</p><h2 className="mt-1 font-semibold">{request.descricao}</h2><p className="mt-2 line-clamp-2 text-sm text-ink-2">{request.localizacao}</p></div><MessageCircle className="shrink-0 text-brand" size={19} /></div><p className="mt-3 text-xs text-ink-3">Toque para abrir a conversa</p></button>)}</div>}
  </section></div></main>
}
function NotificationsScreen({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let active = true
    listNotifications(userId)
      .then((notifications) => { if (active) setItems(notifications) })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as notificações.') })
      .finally(() => { if (active) setLoading(false) })
    const channel = supabase
      .channel(`notificacoes-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notificacoes',
        filter: `usuario_id=eq.${userId}`,
      }, (payload) => {
        if (!active) return
        const notification = payload.new as AppNotification
        setItems((current) => current.some((item) => item.id === notification.id)
          ? current
          : [notification, ...current].sort((first, second) => second.created_at.localeCompare(first.created_at)))
      })
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [userId])

  const markAllRead = async () => {
    setSaving(true)
    setError(null)
    try {
      await markAllNotificationsRead(userId)
      setItems((current) => current.map((item) => ({ ...item, lida: true })))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível atualizar as notificações.')
    } finally {
      setSaving(false)
    }
  }

  const markRead = async (item: AppNotification) => {
    if (item.lida) return
    setItems((current) => current.map((notification) => notification.id === item.id ? { ...notification, lida: true } : notification))
    try {
      await markNotificationRead(userId, item.id)
    } catch (saveError) {
      setItems((current) => current.map((notification) => notification.id === item.id ? { ...notification, lida: false } : notification))
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível atualizar a notificação.')
    }
  }

  const unreadCount = items.filter((item) => !item.lida).length
  return <main className="min-h-screen bg-surface text-ink"><div className="mx-auto max-w-3xl pb-10"><AppHeader onBack={onBack} label="Notificações" /><section className="px-5 sm:px-8"><div className="mb-4 flex items-center justify-between gap-3"><p className="text-sm text-ink-2">{unreadCount ? `${unreadCount} não lida${unreadCount === 1 ? '' : 's'}` : 'Todas as notificações foram lidas'}</p><button onClick={() => void markAllRead()} disabled={!unreadCount || saving} className="text-sm font-semibold text-brand disabled:opacity-50">{saving ? 'Salvando...' : 'Marcar todas como lidas'}</button></div>
    {error && <p role="alert" className="mb-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {loading ? <p className="request-card text-sm text-ink-2">Carregando notificações...</p> : items.length === 0 ? <div className="request-card mt-3 text-center"><Bell className="mx-auto text-brand" size={28} /><h1 className="mt-4 font-sora text-lg font-bold">Nenhuma notificação</h1><p className="mt-2 text-sm leading-6 text-ink-2">Atualizações de pedidos, orçamentos, mensagens e serviços aparecerão aqui.</p></div> : <div className="space-y-3">{items.map((item) => <button key={item.id} onClick={() => void markRead(item)} className={`request-card flex w-full items-start gap-3 text-left ${item.lida ? 'opacity-75' : 'border-brand/30'}`}><span className={`icon-box shrink-0 ${item.lida ? 'bg-white/5 text-ink-3' : 'bg-brand/15 text-brand'}`}><Bell size={18} /></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><strong className="font-sora">{item.titulo}</strong><Pill tone={item.lida ? 'neutral' : 'orange'}>{item.lida ? 'Lida' : 'Nova'}</Pill></span><span className="mt-1 block text-sm leading-6 text-ink-2">{item.descricao}</span><time className="mt-2 block text-xs text-ink-3">{new Date(item.created_at).toLocaleString('pt-BR')}</time></span></button>)}</div>}
  </section></div></main>
}

function ChatAttachment({ message }: { message: RequestMessage }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    if (!message.anexo_path) return
    createChatAttachmentUrl(message.anexo_path)
      .then((signedUrl) => { if (active) setUrl(signedUrl) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [message.anexo_path])

  if (failed) return <p className="mt-2 text-xs opacity-75">Este anexo não está disponível.</p>
  if (!url) return <p className="mt-2 text-xs opacity-75">Carregando anexo privado...</p>
  const mime = message.anexo_mime ?? ''
  return <div className="mt-2"><p className="mb-1 max-w-64 truncate text-[11px] opacity-75">{message.anexo_nome ?? 'Anexo'}</p>{mime.startsWith('image/') ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={message.anexo_nome ?? 'Imagem enviada na conversa'} loading="lazy" className="max-h-64 max-w-full rounded-xl object-contain" /></a> : mime.startsWith('audio/') ? <audio controls preload="none" src={url} className="max-w-full" /> : mime.startsWith('video/') ? <video controls preload="none" src={url} className="max-h-72 max-w-full rounded-xl" /> : <a href={url} target="_blank" rel="noreferrer" className="underline">Abrir anexo</a>}</div>
}

function Welcome({ onCustomer, onProvider, onLogin }: { onCustomer: () => void; onProvider: () => void; onLogin: () => void }) {
  return (
    <main className="min-h-screen bg-surface text-ink">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-5 sm:px-8">
        <nav className="flex items-center justify-between"><Brand /><div className="flex items-center gap-3"><Pill tone="orange">Brasil · 27 UFs</Pill><AppControls /></div></nav>
        <section className="grid flex-1 items-center gap-12 py-14 lg:grid-cols-[1.1fr_.9fr] lg:py-20">
          <div className="max-w-2xl animate-fade-up">
            <Pill tone="green">Clientes e profissionais</Pill>
            <h1 className="mt-6 font-sora text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">Sua obra, do jeito <span className="text-brand">certo.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-ink-2 sm:text-lg">Peça serviços residenciais, compare orçamentos e acompanhe cada etapa com profissionais da sua cidade.</p>
            <div className="mt-8 grid max-w-lg gap-3 sm:grid-cols-2">
              <button onClick={onCustomer} className="role-card group text-left"><span className="icon-box bg-brand/15 text-brand"><House size={22} /></span><span><strong>Preciso contratar</strong><small>Sou cliente</small></span><ChevronRight className="ml-auto text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-brand" size={20} /></button>
              <button onClick={onProvider} className="role-card group text-left"><span className="icon-box bg-emerald-500/15 text-emerald-300"><BriefcaseBusiness size={22} /></span><span><strong>Quero trabalhar</strong><small>Sou profissional</small></span><ChevronRight className="ml-auto text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-emerald-300" size={20} /></button>
            </div>
            <p className="mt-5 text-sm text-ink-3">Já possui uma conta? <button onClick={onLogin} className="font-semibold text-brand hover:text-brand-light">Entrar</button></p>
          </div>
          <div className="phone-frame mx-auto w-full max-w-[380px] animate-fade-up [animation-delay:120ms]">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Como funciona</p>
            <h2 className="mt-2 font-sora text-xl font-bold">Do pedido à avaliação</h2>
            <ol className="mt-6 space-y-4">
              <li className="flex gap-3"><span className="icon-box h-9 w-9 shrink-0 bg-brand/15 text-brand">1</span><div><strong className="text-sm">Descreva o serviço</strong><p className="mt-1 text-xs leading-5 text-ink-2">Informe cidade, endereço e o que precisa.</p></div></li>
              <li className="flex gap-3"><span className="icon-box h-9 w-9 shrink-0 bg-brand/15 text-brand">2</span><div><strong className="text-sm">Compare orçamentos</strong><p className="mt-1 text-xs leading-5 text-ink-2">Veja valor, prazo e perfil antes de escolher.</p></div></li>
              <li className="flex gap-3"><span className="icon-box h-9 w-9 shrink-0 bg-emerald-500/15 text-emerald-300">3</span><div><strong className="text-sm">Acompanhe com segurança</strong><p className="mt-1 text-xs leading-5 text-ink-2">Confirme a conclusão com PIN e avalie o serviço.</p></div></li>
            </ol>
          </div>
        </section>
        <footer className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/5 pt-5 text-xs text-ink-3"><span><ShieldCheck className="mr-1 inline text-emerald-400" size={14} /> Perfis e pedidos vinculados à conta</span><span><CreditCard className="mr-1 inline text-brand" size={14} /> Pagamentos não integrados</span><span><Camera className="mr-1 inline text-sky-300" size={14} /> Fotos privadas anexadas ao pedido</span></footer>
      </div>
    </main>
  )
}
function RequestPhotoGallery({ request }: { request: DbRequest }) {
  const [photos, setPhotos] = useState<{ name: string; url: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    listRequestPhotos(request.id, request.cliente_id)
      .then((items) => { if (active) setPhotos(items) })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Fotos indisponíveis.') })
    return () => { active = false }
  }, [request.id, request.cliente_id])

  if (!photos.length && !error) return null
  return <div className="mt-4"><p className="mb-2 text-xs font-semibold text-ink-3">Fotos do pedido</p>{error ? <p className="text-xs text-ink-3">Fotos indisponíveis.</p> : <div className="flex flex-wrap gap-2">{photos.map((photo) => <a key={photo.name} href={photo.url} target="_blank" rel="noreferrer" aria-label="Abrir foto do pedido" className="block h-20 w-20 overflow-hidden rounded-xl border border-white/10"><img src={photo.url} alt="Foto anexada ao pedido" loading="lazy" className="h-full w-full object-cover" /></a>)}</div>}</div>
}

function RequestForm({ category, sent, busy = false, error = null, warning = null, state = '', city = '', preferredProfessional = null, onBack, onSubmit, onDone }: { category: string; sent: boolean; busy?: boolean; error?: string | null; warning?: string | null; state?: string; city?: string; preferredProfessional?: DbProfessional | null; onBack: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onDone: () => void }) {
  const { categories: categoryOptions } = useServiceCategories()
  const categories = buildCategoryCards(categoryOptions)
  const [selectedCategory, setSelectedCategory] = useState(category)
  const [requestState, setRequestState] = useState(state)
  const [requestCity, setRequestCity] = useState(city)
  const [urgency, setUrgency] = useState<'normal' | 'urgente'>('normal')
  const [serviceMode, setServiceMode] = useState<'rapido' | 'comparar'>('comparar')
  const [selectedPhotos, setSelectedPhotos] = useState<File[]>([])
  const [photoError, setPhotoError] = useState<string | null>(null)
  if (sent) return <RequestSuccess warning={warning} onDone={onDone} />
  const choosePhotos = (files: FileList | null) => {
    const next = Array.from(files ?? [])
    try {
      validateRequestPhotos(next)
      setSelectedPhotos(next)
      setPhotoError(null)
    } catch (selectError) {
      setSelectedPhotos([])
      setPhotoError(selectError instanceof Error ? selectError.message : 'Confira os arquivos anexados.')
    }
  }
  return <main className="min-h-screen bg-surface text-ink"><div className="mx-auto max-w-2xl"><AppHeader onBack={onBack} label="Novo pedido" /><form onSubmit={onSubmit} className="px-5 pb-10 sm:px-8"><span className="step-label">NOVO PEDIDO · BRASIL</span><h1 className="mt-3 font-sora text-2xl font-bold">Conte o que aconteceu</h1><p className="mt-2 text-sm leading-6 text-ink-2">Os detalhes ajudam o profissional a preparar um orçamento mais preciso.</p>{preferredProfessional && <div className="mt-4 rounded-xl border border-brand/25 bg-brand/10 p-3 text-sm text-orange-100"><Star className="mr-2 inline" size={15} fill="currentColor" /> Este pedido será direcionado a {preferredProfessional.profiles?.nome ?? categoryName(preferredProfessional.categoria)}.</div>}
    <label className="field-label mt-7">Categoria</label><input type="hidden" name="categoria" value={categories.find((item) => item.value === selectedCategory)?.value ?? categories[0].value} /><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{categories.map((item) => <button type="button" onClick={() => setSelectedCategory(item.value)} key={item.value} aria-pressed={item.value === selectedCategory} className={`choice-button ${item.value === selectedCategory ? 'selected' : ''}`}><item.icon size={17} />{item.name}</button>)}</div><CostSimulator selectedCategory={selectedCategory} estado={requestState} cidade={requestCity} onApplyCategory={setSelectedCategory} />
    <label className="field-label mt-6" htmlFor="request-description">Descreva o serviço</label><textarea id="request-description" name="descricao" required minLength={10} placeholder="Ex.: A torneira da pia está pingando mesmo fechada." className="form-control min-h-32 resize-y" />
    <label className="field-label mt-6">Fotos <span className="font-normal text-ink-3">(opcional, até 3)</span></label><label className="upload-zone cursor-pointer"><Camera size={21} /><span><strong>Escolher fotos do serviço</strong><small>JPG ou PNG · máximo de 10 MB por foto</small></span><input type="file" name="fotos" accept="image/jpeg,image/png" multiple onChange={(event) => choosePhotos(event.currentTarget.files)} className="sr-only" /></label>{selectedPhotos.length > 0 && <ul className="mt-2 space-y-1 text-xs text-ink-3">{selectedPhotos.map((photo) => <li key={`${photo.name}-${photo.size}`}>{photo.name} · {(photo.size / 1024 / 1024).toFixed(1)} MB</li>)}</ul>}{photoError && <p role="alert" className="mt-2 text-sm text-red-200">{photoError}</p>}
    <p className="field-label mt-6">Onde será o serviço?</p><BrazilLocationFields prefix="request" className="mt-2" state={requestState} city={requestCity} onStateChange={(nextState) => { setRequestState(nextState); setRequestCity('') }} onCityChange={setRequestCity} /><label className="mt-3 block"><span className="field-label">Endereço, bairro ou ponto de referência</span><input id="request-location" name="localizacao" required minLength={3} maxLength={300} autoComplete="street-address" className="form-control mt-2" placeholder="Ex.: Rua das Flores, Centro" /></label>
    <label className="field-label mt-6">Como quer contratar?</label><div className="grid gap-3 sm:grid-cols-2">{([{ value: 'rapido', title: 'Quero o mais rápido', detail: 'Avisamos profissionais disponíveis para enviarem propostas.', icon: Clock3 }, { value: 'comparar', title: 'Quero comparar opções', detail: 'Compare avaliação, comentários, prazo e preço.', icon: Star }] as const).map(({ value, title, detail, icon: Icon }) => <label key={value} className={`choice-button min-h-24 items-start ${serviceMode === value ? 'selected' : ''}`}><input className="sr-only" type="radio" name="modo_atendimento" value={value} checked={serviceMode === value} onChange={() => setServiceMode(value)} /><Icon className="mt-0.5 shrink-0" size={18} /><span><strong className="block text-sm">{title}</strong><small className="mt-1 block whitespace-normal text-xs leading-5 text-ink-2">{detail}</small></span></label>)}</div>
    <label className="field-label mt-6">Urgência do serviço</label><div className="grid grid-cols-2 gap-3">{([{ value: 'normal', label: 'Normal', icon: CalendarDays }, { value: 'urgente', label: 'Urgente', icon: Clock3 }] as const).map(({ value, label, icon: Icon }) => <label key={value} className={`choice-button justify-center ${urgency === value ? 'selected' : ''}`}><input className="sr-only" type="radio" name="urgencia" value={value} checked={urgency === value} onChange={() => setUrgency(value)} /><Icon size={17} />{label}</label>)}</div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}<button disabled={busy || Boolean(photoError)} className="primary-button mt-8 w-full disabled:cursor-wait disabled:opacity-60" type="submit">{busy ? 'Enviando pedido...' : 'Pedir orçamentos'} <ArrowRight size={18} /></button><p className="mt-4 text-center text-xs leading-5 text-ink-3"><ShieldCheck className="mr-1 inline text-emerald-400" size={14} /> Você escolhe o profissional e aprova o orçamento antes de combinar o pagamento.</p></form></div></main>
}

function RequestSuccess({ warning, onDone }: { warning?: string | null; onDone: () => void }) {
  return <main className="flex min-h-screen items-center justify-center bg-surface px-5 text-ink"><section className="success-card animate-fade-up text-center"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300"><Check size={31} /></span><h1 className="mt-6 font-sora text-2xl font-bold">Pedido enviado</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-ink-2">Seu pedido foi salvo no ObraFácil. Acompanhe no painel enquanto profissionais da categoria enviam propostas.</p>{warning && <p role="status" className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-left text-sm text-amber-100">{warning}</p>}<div className="mt-7 rounded-xl border border-white/10 bg-black/20 p-4 text-left"><p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Próximo passo</p><p className="mt-2 text-sm"><span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">1</span> Compare as propostas e escolha quem fará o serviço.</p></div><button onClick={onDone} className="primary-button mt-7 w-full">Acompanhar pedidos</button></section></main>
}
function Metric({ icon, label, value, tone = 'text-white', detail }: { icon: React.ReactNode; label: string; value: string; tone?: string; detail?: string }) {
  return <article className="metric-card"><span className={`mb-3 block ${tone}`}>{icon}</span><strong className={`font-sora text-2xl ${tone}`}>{value}</strong><small>{label}</small>{detail && <small className="mt-1 text-ink-3">{detail}</small>}</article>
}

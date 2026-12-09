import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, ClipboardList, Flag, LoaderCircle, Plus, ShieldCheck, Tags, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

type AdminCategory = {
  slug: string
  nome: string
  grupo: string
  descricao: string
  ativo: boolean
  ordem: number
}

type AdminCase = {
  id: string
  pedido_id: string
  solicitante_nome: string
  assunto: string
  detalhes: string
  status: 'aberto' | 'em_analise' | 'resolvido' | 'cancelado'
  observacao_admin: string | null
  created_at: string
  categoria: string
  cidade: string | null
  estado: string | null
  cliente_nome: string
  profissional_nome: string
}

type AdminReport = {
  id: string
  denunciante_nome: string
  denunciado_nome: string
  motivo: string
  detalhes: string | null
  status: 'aberta' | 'em_analise' | 'resolvida'
  created_at: string
}

type AdminTab = 'chamados' | 'denuncias' | 'categorias'

const emptyCategory = { nome: '', grupo: '', descricao: '', ordem: '500' }

function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}

function statusLabel(status: string) {
  return ({ aberto: 'Aberto', em_analise: 'Em análise', resolvido: 'Resolvido', cancelado: 'Cancelado', aberta: 'Aberta', resolvida: 'Resolvida' } as Record<string, string>)[status] ?? status
}

function StatusBadge({ status }: { status: string }) {
  const active = status === 'aberto' || status === 'aberta'
  const inProgress = status === 'em_analise'
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${active ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : inProgress ? 'border-sky-400/30 bg-sky-400/10 text-sky-200' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'}`}>{statusLabel(status)}</span>
}

export default function AdminConsole() {
  const navigate = useNavigate()
  const { session } = useAuth()
  const [checkingAccess, setCheckingAccess] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [activeTab, setActiveTab] = useState<AdminTab>('chamados')
  const [categories, setCategories] = useState<AdminCategory[]>([])
  const [cases, setCases] = useState<AdminCase[]>([])
  const [reports, setReports] = useState<AdminReport[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [caseNotes, setCaseNotes] = useState<Record<string, string>>({})
  const [categoryDraft, setCategoryDraft] = useState(emptyCategory)
  const [categoryBusy, setCategoryBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const checkAccess = async () => {
      if (!session?.user.id) {
        setIsAdmin(false)
        setCheckingAccess(false)
        return
      }
      const { data, error } = await supabase.rpc('eh_admin_obrafacil')
      if (!active) return
      if (error) {
        setErrorMessage('A área administrativa ainda não foi configurada no Supabase. A equipe precisa aplicar a migração de administração.')
        setIsAdmin(false)
      } else {
        setIsAdmin(Boolean(data))
        setErrorMessage(null)
      }
      setCheckingAccess(false)
    }
    void checkAccess()
    return () => { active = false }
  }, [session?.user.id])

  const reload = useCallback(async () => {
    setLoading(true)
    setErrorMessage(null)
    try {
      const [categoryResult, caseResult, reportResult] = await Promise.all([
        supabase.rpc('admin_listar_categorias'),
        supabase.rpc('admin_listar_chamados'),
        supabase.rpc('admin_listar_denuncias'),
      ])
      const firstError = categoryResult.error ?? caseResult.error ?? reportResult.error
      if (firstError) throw firstError
      setCategories((categoryResult.data ?? []) as AdminCategory[])
      setCases((caseResult.data ?? []) as AdminCase[])
      setReports((reportResult.data ?? []) as AdminReport[])
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível atualizar os dados administrativos.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isAdmin) void reload()
  }, [isAdmin, reload])

  const updateCase = async (item: AdminCase, status: 'em_analise' | 'resolvido') => {
    setBusyId(item.id)
    try {
      const { error } = await supabase.rpc('admin_atualizar_chamado', {
        p_chamado_id: item.id,
        p_status: status,
        p_observacao: caseNotes[item.id]?.trim() || null,
      })
      if (error) throw error
      toast.success(status === 'resolvido' ? 'Chamado encerrado.' : 'Chamado assumido para análise.')
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o chamado.')
    } finally {
      setBusyId(null)
    }
  }

  const updateReport = async (item: AdminReport, status: 'em_analise' | 'resolvida') => {
    setBusyId(item.id)
    try {
      const { error } = await supabase.rpc('admin_atualizar_denuncia', { p_denuncia_id: item.id, p_status: status })
      if (error) throw error
      toast.success(status === 'resolvida' ? 'Denúncia marcada como resolvida.' : 'Denúncia assumida para análise.')
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar a denúncia.')
    } finally {
      setBusyId(null)
    }
  }

  const saveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const slug = slugify(categoryDraft.nome)
    const order = Number(categoryDraft.ordem)
    if (slug.length < 2) {
      toast.error('O nome precisa gerar um identificador com pelo menos 2 letras.')
      return
    }
    setCategoryBusy(true)
    try {
      const { error } = await supabase.rpc('admin_salvar_categoria', {
        p_slug: slug,
        p_nome: categoryDraft.nome.trim(),
        p_grupo: categoryDraft.grupo.trim(),
        p_descricao: categoryDraft.descricao.trim(),
        p_ativo: true,
        p_ordem: order,
      })
      if (error) throw error
      toast.success('Categoria adicionada ao catálogo.')
      setCategoryDraft(emptyCategory)
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar a categoria.')
    } finally {
      setCategoryBusy(false)
    }
  }

  const toggleCategory = async (category: AdminCategory) => {
    setBusyId(category.slug)
    try {
      const { error } = await supabase.rpc('admin_salvar_categoria', {
        p_slug: category.slug,
        p_nome: category.nome,
        p_grupo: category.grupo,
        p_descricao: category.descricao,
        p_ativo: !category.ativo,
        p_ordem: category.ordem,
      })
      if (error) throw error
      toast.success(category.ativo ? 'Categoria desativada.' : 'Categoria reativada.')
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível alterar a categoria.')
    } finally {
      setBusyId(null)
    }
  }

  return <main className="min-h-screen bg-surface px-4 pb-12 text-ink sm:px-8">
    <header className="mx-auto flex max-w-5xl items-center justify-between py-5">
      <button type="button" onClick={() => navigate('/')} className="touch-button inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={17} /> Voltar ao app</button>
      <button type="button" onClick={() => void supabase.auth.signOut()} className="touch-button rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-ink-2 hover:text-ink">Sair</button>
    </header>

    <section className="mx-auto max-w-5xl">
      <div className="rounded-3xl border border-white/10 bg-surface-2 p-5 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand/15 text-brand"><ShieldCheck size={24} /></span>
          <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">Operação ObraFácil</p><h1 className="mt-1 font-sora text-2xl font-bold">Painel administrativo</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-ink-2">Área restrita para atendimento, análise de denúncias e manutenção das categorias nacionais.</p></div>
        </div>

        {checkingAccess && <div className="mt-8 flex items-center gap-2 text-sm text-ink-2"><LoaderCircle className="animate-spin" size={18} /> Conferindo acesso seguro…</div>}
        {!checkingAccess && !session && <div className="mt-8 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100">Entre primeiro na sua conta pela tela principal. O acesso administrativo só funciona para contas autorizadas pelo proprietário do projeto.</div>}
        {!checkingAccess && session && !isAdmin && <div className="mt-8 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100">Esta conta não está na lista de administradores. Se você é o responsável pelo projeto, configure o acesso uma única vez pelo SQL Editor usando as instruções no README.</div>}
        {isAdmin && <>
          <div className="mt-7 flex flex-wrap gap-2 border-b border-white/10 pb-4">
            {([
              ['chamados', ClipboardList, `Chamados (${cases.filter((item) => ['aberto', 'em_analise'].includes(item.status)).length})`],
              ['denuncias', Flag, `Denúncias (${reports.filter((item) => item.status !== 'resolvida').length})`],
              ['categorias', Tags, `Categorias (${categories.filter((item) => item.ativo).length})`],
            ] as const).map(([tab, Icon, label]) => <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${activeTab === tab ? 'border-brand/40 bg-brand/10 text-orange-100' : 'border-white/10 bg-white/5 text-ink-2 hover:text-ink'}`}><Icon size={16} />{label}</button>)}
            <button type="button" onClick={() => void reload()} disabled={loading} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-ink-2 disabled:opacity-50">{loading ? <LoaderCircle className="animate-spin" size={15} /> : <span aria-hidden="true">↻</span>} Atualizar</button>
          </div>

          {errorMessage && <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{errorMessage}</p>}

          {activeTab === 'chamados' && <div className="mt-5 space-y-4">
            {cases.length === 0 && <p className="rounded-2xl border border-white/10 p-6 text-sm text-ink-2">Ainda não há chamados registrados.</p>}
            {cases.map((item) => <article key={item.id} className="rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><StatusBadge status={item.status} /><h2 className="mt-2 font-semibold">{item.assunto}</h2><p className="mt-1 text-xs text-ink-3">{formatDate(item.created_at)} · Pedido {item.pedido_id.slice(0, 8)}</p></div><span className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-ink-2">{item.categoria} · {[item.cidade, item.estado].filter(Boolean).join(', ')}</span></div>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-ink-2">{item.detalhes}</p>
              <p className="mt-3 text-xs text-ink-3">Solicitante: {item.solicitante_nome} · Cliente: {item.cliente_nome} · Profissional: {item.profissional_nome}</p>
              {item.observacao_admin && <p className="mt-3 rounded-lg bg-emerald-400/10 p-3 text-sm text-emerald-100">Registro de atendimento: {item.observacao_admin}</p>}
              {['aberto', 'em_analise'].includes(item.status) && <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input value={caseNotes[item.id] ?? ''} onChange={(event) => setCaseNotes((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={2000} placeholder="Nota interna para encerrar (opcional)" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-brand/60" />
                {item.status === 'aberto' && <button type="button" disabled={busyId === item.id} onClick={() => void updateCase(item, 'em_analise')} className="rounded-xl border border-sky-400/25 bg-sky-400/10 px-3 py-2 text-sm text-sky-100 disabled:opacity-50">Assumir análise</button>}
                <button type="button" disabled={busyId === item.id} onClick={() => void updateCase(item, 'resolvido')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-emerald-100 disabled:opacity-50"><Check size={16} /> Encerrar chamado</button>
              </div>}
            </article>)}
          </div>}

          {activeTab === 'denuncias' && <div className="mt-5 space-y-4">
            {reports.length === 0 && <p className="rounded-2xl border border-white/10 p-6 text-sm text-ink-2">Ainda não há denúncias registradas.</p>}
            {reports.map((item) => <article key={item.id} className="rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><StatusBadge status={item.status} /><h2 className="mt-2 font-semibold">{item.motivo}</h2><p className="mt-1 text-xs text-ink-3">{formatDate(item.created_at)}</p></div><span className="rounded-lg bg-red-400/10 px-2.5 py-1.5 text-xs text-red-100">Perfil denunciado: {item.denunciado_nome}</span></div>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-ink-2">{item.detalhes || 'Nenhum detalhe adicional.'}</p><p className="mt-3 text-xs text-ink-3">Denunciante: {item.denunciante_nome}</p>
              {item.status !== 'resolvida' && <div className="mt-4 flex gap-2">{item.status === 'aberta' && <button type="button" disabled={busyId === item.id} onClick={() => void updateReport(item, 'em_analise')} className="rounded-xl border border-sky-400/25 bg-sky-400/10 px-3 py-2 text-sm text-sky-100 disabled:opacity-50">Assumir análise</button>}<button type="button" disabled={busyId === item.id} onClick={() => void updateReport(item, 'resolvida')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-emerald-100 disabled:opacity-50"><Check size={16} /> Marcar resolvida</button></div>}
            </article>)}
          </div>}

          {activeTab === 'categorias' && <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <form onSubmit={(event) => void saveCategory(event)} className="h-fit rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5">
              <h2 className="font-semibold">Adicionar serviço</h2><p className="mt-1 text-sm leading-5 text-ink-2">O identificador é criado automaticamente a partir do nome.</p>
              <label className="mt-4 block text-xs font-semibold text-ink-2">Nome<input required minLength={2} maxLength={100} value={categoryDraft.nome} onChange={(event) => setCategoryDraft((current) => ({ ...current, nome: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-brand/60" placeholder="Ex.: Instalador de energia solar" /></label>
              <label className="mt-3 block text-xs font-semibold text-ink-2">Grupo<input required minLength={2} maxLength={80} value={categoryDraft.grupo} onChange={(event) => setCategoryDraft((current) => ({ ...current, grupo: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-brand/60" placeholder="Ex.: Instalações" /></label>
              <label className="mt-3 block text-xs font-semibold text-ink-2">Descrição<input maxLength={500} value={categoryDraft.descricao} onChange={(event) => setCategoryDraft((current) => ({ ...current, descricao: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-brand/60" placeholder="Que tipos de serviço inclui?" /></label>
              <label className="mt-3 block text-xs font-semibold text-ink-2">Ordem<input type="number" min="0" max="10000" required value={categoryDraft.ordem} onChange={(event) => setCategoryDraft((current) => ({ ...current, ordem: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-brand/60" /></label>
              <button type="submit" disabled={categoryBusy} className="primary-button mt-4 w-full disabled:opacity-60">{categoryBusy ? <LoaderCircle className="animate-spin" size={16} /> : <Plus size={16} />} Adicionar categoria</button>
            </form>
            <div className="space-y-2">
              {categories.map((category) => <article key={category.slug} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{category.nome}</strong><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${category.ativo ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-white/10 bg-white/5 text-ink-3'}`}>{category.ativo ? 'Ativa' : 'Pausada'}</span></div><p className="mt-1 truncate text-xs text-ink-3">{category.grupo} · {category.slug}</p>{category.descricao && <p className="mt-1 line-clamp-2 text-xs text-ink-2">{category.descricao}</p>}</div>
                <button type="button" disabled={busyId === category.slug} onClick={() => void toggleCategory(category)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${category.ativo ? 'border border-red-400/20 bg-red-400/10 text-red-100' : 'border border-emerald-400/20 bg-emerald-400/10 text-emerald-100'}`} aria-label={category.ativo ? `Desativar ${category.nome}` : `Reativar ${category.nome}`}>{category.ativo ? <X size={16} /> : <Check size={16} />}</button>
              </article>)}
            </div>
          </div>}
        </>}
      </div>
    </section>
  </main>
}

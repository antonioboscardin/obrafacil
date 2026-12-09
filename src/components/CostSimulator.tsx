import { useEffect, useState } from 'react'
import { Calculator, Check, Info, X } from 'lucide-react'
import { getHistoricalQuoteEstimate, type HistoricalQuoteEstimate, type ServiceCategory } from '../lib/obrafacil'
import { costEstimates, formatEstimateCurrency, serviceComplexities, type ServiceComplexity } from '../lib/cost-estimates'
import { useServiceCategories } from '../contexts/ServiceCategoriesContext'
import { categoryLabel } from '../lib/service-categories'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'

interface CostSimulatorProps {
  selectedCategory: ServiceCategory
  estado?: string
  cidade?: string
  onApplyCategory: (category: ServiceCategory) => void
}

const sourceByCategory: Partial<Record<ServiceCategory, { label: string; href: string }>> = {
  encanador: { label: 'Guia de preços de encanador', href: 'https://prummo.app/pt-BR/guias/quanto-custa-um-encanador' },
  eletricista: { label: 'Tabela de preços de eletricista', href: 'https://www.getninjas.com.br/reformas-e-reparos/eletricista/preco/eletricista' },
  pedreiro: { label: 'Referências de mão de obra de pedreiro', href: 'https://loqal.com.br/precos/pedreiro/mao-de-obra-de-pedreiro' },
}

export default function CostSimulator({ selectedCategory, estado = '', cidade = '', onApplyCategory }: CostSimulatorProps) {
  const { categories } = useServiceCategories()
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState(selectedCategory)
  const [complexity, setComplexity] = useState<ServiceComplexity>('simples')
  const [historicalEstimate, setHistoricalEstimate] = useState<HistoricalQuoteEstimate | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const estimate = costEstimates[category]?.[complexity]
  const source = sourceByCategory[category]
  const midpoint = estimate ? Math.round((estimate.min + estimate.max) / 2) : null

  useEffect(() => {
    if (!open) return
    let active = true
    Promise.resolve().then(() => {
      if (active) setHistoryLoading(true)
      return getHistoricalQuoteEstimate(category, estado, cidade)
    })
      .then((result) => { if (active) setHistoricalEstimate(result) })
      .catch(() => { if (active) setHistoricalEstimate(null) })
      .finally(() => { if (active) setHistoryLoading(false) })
    return () => { active = false }
  }, [open, category, estado, cidade])

  const showSimulator = () => {
    setCategory(selectedCategory)
    setOpen(true)
  }

  return <>
    <button type="button" onClick={showSimulator} className="secondary-button mt-5 min-h-11 w-full justify-center border-brand/25 text-brand">
      <Calculator size={17} /> Simular custo antes de publicar
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="max-h-[90vh] max-w-xl overflow-y-auto border border-white/10 bg-surface-2 p-5 text-ink shadow-2xl sm:p-7">
        <DialogHeader className="pr-10 text-left">
          <p className="step-label">PLANEJE SEU PEDIDO</p>
          <DialogTitle className="font-sora text-2xl">Calculadora de custos</DialogTitle>
          <DialogDescription className="leading-6 text-ink-2">Escolha categoria e complexidade para ver uma faixa de referência nacional, antes de pedir orçamentos.</DialogDescription>
        </DialogHeader>
        <button type="button" onClick={() => setOpen(false)} className="touch-button absolute right-4 top-4 rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar simulador">
          <X size={18} />
        </button>
        <label className="block">
          <span className="field-label">Categoria do serviço</span>
          <select value={category} onChange={(event) => setCategory(event.target.value as ServiceCategory)} className="form-control mt-2">
            {categories.map((item) => <option key={item.slug} value={item.slug}>{item.nome}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="field-label">Complexidade</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {serviceComplexities.map((item) => <button key={item.value} type="button" aria-pressed={complexity === item.value} onClick={() => setComplexity(item.value)} className={`choice-button min-h-16 flex-col items-start gap-1 text-left ${complexity === item.value ? 'selected' : ''}`}>
              <span className="font-semibold">{item.label}</span><span className="text-xs leading-4 text-ink-2">{item.description}</span>
            </button>)}
          </div>
        </fieldset>
        <section className="rounded-2xl border border-brand/25 bg-brand/10 p-5" aria-live="polite">
          <div className="flex items-center gap-2 text-sm font-semibold text-orange-100"><Calculator size={17} /> Faixa de referência · {categoryLabel(category, categories)}</div>
          {estimate && midpoint != null ? <><p className="mt-3 font-sora text-3xl font-extrabold">{formatEstimateCurrency(estimate.min)}–{formatEstimateCurrency(estimate.max)}</p><p className="mt-2 text-sm text-ink-2">Ponto médio da faixa: <strong className="text-ink">{formatEstimateCurrency(midpoint)}</strong></p><p className="mt-2 text-xs leading-5 text-ink-2">Referência para {estimate.example}; varia por cidade, urgência, tamanho, acesso e materiais.</p></> : historicalEstimate ? <><p className="mt-3 font-sora text-3xl font-extrabold">{formatEstimateCurrency(Number(historicalEstimate.valor_minimo))}–{formatEstimateCurrency(Number(historicalEstimate.valor_maximo))}</p><p className="mt-2 text-sm text-ink-2">Média de {historicalEstimate.amostra} propostas aceitas: <strong className="text-ink">{formatEstimateCurrency(Number(historicalEstimate.valor_medio))}</strong>.</p><p className="mt-2 text-xs leading-5 text-ink-2">São valores propostos no app, não comprovantes de pagamento.</p></> : <p className="mt-3 text-sm leading-6 text-ink-2">Ainda não temos referências suficientes para sugerir uma faixa confiável. Compare as propostas dos profissionais antes de decidir.</p>}
        </section>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4" aria-live="polite">
          <p className="text-sm font-semibold">Histórico do ObraFácil · {cidade || 'Brasil'}{estado ? `/${estado}` : ''}</p>
          {historyLoading ? <p className="mt-2 text-xs text-ink-3">Consultando propostas aceitas...</p> : historicalEstimate ? <><p className="mt-2 text-sm text-ink-2">{historicalEstimate.amostra} propostas aceitas · média {formatEstimateCurrency(Number(historicalEstimate.valor_medio))} · faixa {formatEstimateCurrency(Number(historicalEstimate.valor_minimo))}–{formatEstimateCurrency(Number(historicalEstimate.valor_maximo))}</p>{historicalEstimate.valor_hora_media != null && <p className="mt-1 text-xs text-ink-2">Média horária informada: {formatEstimateCurrency(Number(historicalEstimate.valor_hora_media))}/h</p>}<p className="mt-1 text-xs leading-5 text-ink-3">Valores enviados em propostas aceitas no app; não confirmam pagamento realizado.</p></> : <p className="mt-2 text-xs leading-5 text-ink-3">Ainda não há cinco propostas aceitas nessa região. Exibiremos essa referência quando houver amostra suficiente.</p>}
        </section>
        <p className="flex gap-2 rounded-xl border border-sky-400/20 bg-sky-400/5 p-3 text-xs leading-5 text-ink-2"><Info className="mt-0.5 shrink-0 text-sky-300" size={15} />Estimativa informativa de mão de obra. Materiais e deslocamento podem ser cobrados à parte. O valor final depende da vistoria e do orçamento profissional.</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {source && <a href={source.href} target="_blank" rel="noreferrer" className="text-xs text-ink-3 underline decoration-white/20 underline-offset-4 hover:text-ink">{source.label} ↗</a>}
          <button type="button" onClick={() => { onApplyCategory(category); setOpen(false) }} className="primary-button min-h-10 text-sm">Usar categoria no pedido <Check size={16} /></button>
        </div>
      </DialogContent>
    </Dialog>
  </>
}

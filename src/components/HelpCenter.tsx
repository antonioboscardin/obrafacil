import { useEffect } from 'react'
import { AlertTriangle, Check, CircleHelp, CreditCard, LockKeyhole, ShieldCheck, X } from 'lucide-react'
import { useAppSettings } from '../contexts/AppSettingsContext'

export default function HelpCenter() {
  const { helpOpen, setHelpOpen } = useAppSettings()

  useEffect(() => {
    if (!helpOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelpOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [helpOpen, setHelpOpen])

  if (!helpOpen) return null

  return <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false) }}>
    <section role="dialog" aria-modal="true" aria-labelledby="help-center-title" className="w-full max-w-2xl rounded-3xl border border-white/10 bg-surface-2 p-5 text-ink shadow-2xl sm:p-7">
      <header className="flex items-start justify-between gap-4">
        <div><p className="step-label">OBRAFÁCIL · AJUDA E SEGURANÇA</p><h2 id="help-center-title" className="mt-2 font-sora text-2xl font-bold">Central de Ajuda</h2><p className="mt-2 text-sm leading-6 text-ink-2">Orientações rápidas para contratar com mais segurança e resolver problemas durante o serviço.</p></div>
        <button type="button" onClick={() => setHelpOpen(false)} className="touch-button rounded-xl border border-white/10 bg-white/5 p-2 text-ink-2" aria-label="Fechar Central de Ajuda"><X size={19} /></button>
      </header>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <article className="help-step-card"><span className="help-step-icon"><Check size={17} /></span><strong>Compare antes</strong><p>Confira escopo, materiais, prazo e valor do orçamento pelo app.</p></article>
        <article className="help-step-card"><span className="help-step-icon"><LockKeyhole size={17} /></span><strong>Proteja seu PIN</strong><p>Compartilhe o código só após vistoriar o serviço concluído.</p></article>
        <article className="help-step-card"><span className="help-step-icon"><ShieldCheck size={17} /></span><strong>Registre no app</strong><p>Use o chat e abra um chamado vinculado ao pedido se houver problema.</p></article>
      </div>

      <aside className="mt-4 flex gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">
        <AlertTriangle className="mt-0.5 shrink-0" size={19} />
        <p><strong>Alerta anti-golpe:</strong> o ObraFácil não pede PIX, senha ou pagamento antecipado pelo chat. O app não processa pagamentos; combine valores diretamente e não pague antes de verificar o local e o início do serviço.</p>
      </aside>

      <div className="mt-5 space-y-2">
        <details className="help-faq-item"><summary><span><LockKeyhole size={17} /> Quando devo informar o PIN?</span><CircleHelp size={16} /></summary><p>Somente depois de conferir pessoalmente o resultado do serviço. O profissional digita o PIN no painel para confirmar a conclusão. Nunca envie o código antes da vistoria.</p></details>
        <details className="help-faq-item"><summary><span><CreditCard size={17} /> Como pagar sem cair em golpe?</span><CircleHelp size={16} /></summary><p>Compare o orçamento, combine condições registradas no chat e evite adiantamentos sem vistoria ou início do trabalho. O ObraFácil não cobra taxa para liberar propostas nem solicita PIX.</p></details>
        <details className="help-faq-item"><summary><span><ShieldCheck size={17} /> O que fazer se algo der errado?</span><CircleHelp size={16} /></summary><p>Abra o pedido em andamento, escolha “Abrir chamado de suporte/disputa” e descreva o ocorrido. Para suspeita de fraude ou comportamento inadequado, use também “Denunciar” no cabeçalho da conversa.</p></details>
        <details className="help-faq-item"><summary><span><CircleHelp size={17} /> Como escolher um profissional?</span><CircleHelp size={16} /></summary><p>Confira categoria, localização, avaliações e serviços concluídos. Peça detalhes sobre materiais e prazo no orçamento antes de aceitar.</p></details>
      </div>
      <button type="button" onClick={() => setHelpOpen(false)} className="primary-button mt-5 w-full">Entendi</button>
    </section>
  </div>
}

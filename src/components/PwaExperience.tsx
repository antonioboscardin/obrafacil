import { useEffect, useState } from 'react'
import { Download, RefreshCw, Share, Smartphone, WifiOff, X } from 'lucide-react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandaloneDisplay() {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true
}

export default function PwaExperience() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(false)
  const [isIos, setIsIos] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setStandalone(isStandaloneDisplay())
    setIsOnline(navigator.onLine)
    setIsIos(/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setStandalone(true)
      setInstallPrompt(null)
      toast.success('ObraFácil instalado na tela inicial.')
    }
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onInstalled)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    if (!offlineReady) return
    toast.success('ObraFácil pronto para abrir sem internet', {
      description: 'A interface pode abrir offline; login, pedidos e conversas precisam de conexão.',
    })
    setOfflineReady(false)
  }, [offlineReady, setOfflineReady])

  const install = async () => {
    if (!installPrompt) return
    try {
      await installPrompt.prompt()
      const { outcome } = await installPrompt.userChoice
      if (outcome === 'accepted') toast.success('Instalação confirmada pelo navegador.')
    } catch {
      toast.error('Não foi possível iniciar a instalação.', {
        description: 'Você também pode instalar pelo menu do navegador.',
      })
    } finally {
      setInstallPrompt(null)
    }
  }

  const dismissInstall = () => setDismissed(true)

  return (
    <>
      {!isOnline && (
        <aside role="status" aria-live="polite" className="fixed inset-x-3 top-3 z-[110] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-amber-400/30 bg-surface-2 p-4 text-sm shadow-2xl">
          <WifiOff className="mt-0.5 shrink-0 text-amber-400" size={18} />
          <div>
            <strong className="block">Sem conexão com a internet</strong>
            <p className="mt-1 leading-5 text-ink-2">Login, pedidos e conversas precisam de conexão. Aguarde a internet voltar antes de compartilhar o PIN.</p>
          </div>
        </aside>
      )}

      {needRefresh && (
        <aside role="status" aria-live="polite" className="fixed inset-x-3 bottom-4 z-[110] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-brand/30 bg-surface-2 p-4 shadow-2xl">
          <RefreshCw className="mt-1 shrink-0 text-brand" size={18} />
          <div className="min-w-0 flex-1">
            <strong className="block">Atualização pronta</strong>
            <p className="mt-1 text-sm leading-5 text-ink-2">Atualize o ObraFácil para receber as melhorias mais recentes.</p>
            <div className="mt-3 flex items-center gap-2">
              <button type="button" onClick={() => void updateServiceWorker(true)} className="primary-button min-h-10 px-4 text-sm">Atualizar agora</button>
              <button type="button" onClick={() => setNeedRefresh(false)} className="touch-button min-h-10 rounded-xl px-3 text-sm text-ink-2">Depois</button>
            </div>
          </div>
          <button type="button" onClick={() => setNeedRefresh(false)} className="touch-button rounded-lg p-1.5 text-ink-3" aria-label="Fechar aviso de atualização"><X size={17} /></button>
        </aside>
      )}

      {!needRefresh && !dismissed && !standalone && (installPrompt || isIos) && (
        <aside role="region" aria-label="Instalar ObraFácil" className="fixed inset-x-3 bottom-4 z-[100] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-white/10 bg-surface-2 p-4 shadow-2xl">
          {isIos && !installPrompt ? <Share className="mt-1 shrink-0 text-brand" size={19} /> : <Smartphone className="mt-1 shrink-0 text-brand" size={19} />}
          <div className="min-w-0 flex-1">
            <strong className="block">Tenha o ObraFácil na tela inicial</strong>
            <p className="mt-1 text-sm leading-5 text-ink-2">
              {installPrompt
                ? 'Abra pedidos e conversas como um app, sem procurar a aba no navegador.'
                : 'No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.'}
            </p>
            <div className="mt-3 flex items-center gap-2">
              {installPrompt && <button type="button" onClick={() => void install()} className="primary-button min-h-10 px-4 text-sm"><Download size={15} /> Instalar</button>}
              <button type="button" onClick={dismissInstall} className="touch-button min-h-10 rounded-xl px-3 text-sm text-ink-2">Agora não</button>
            </div>
          </div>
          <button type="button" onClick={dismissInstall} className="touch-button rounded-lg p-1.5 text-ink-3" aria-label="Fechar sugestão de instalação"><X size={17} /></button>
        </aside>
      )}
    </>
  )
}

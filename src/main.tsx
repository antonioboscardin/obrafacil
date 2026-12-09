import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import App from './App.tsx'

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main style={{ alignItems: 'center', background: '#0f0f0f', color: '#f2f2f2', display: 'flex', fontFamily: 'system-ui, sans-serif', justifyContent: 'center', minHeight: '100vh', padding: 24, textAlign: 'center' }}>
          <section style={{ maxWidth: 420 }}>
            <p style={{ color: '#ff7a35', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase' }}>ObraFácil</p>
            <h1 style={{ fontSize: 26, margin: '16px 0 10px' }}>Não foi possível carregar esta tela.</h1>
            <p style={{ color: '#a0a0a0', lineHeight: 1.6 }}>Atualize a página para tentar novamente. Se o problema continuar, reabra o app pelo atalho da pasta do projeto.</p>
            <button onClick={() => window.location.reload()} style={{ background: '#e65c1a', border: 0, borderRadius: 12, color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700, marginTop: 20, padding: '13px 18px' }}>Atualizar página</button>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
)

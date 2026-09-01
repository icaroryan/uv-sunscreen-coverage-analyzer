import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

class RootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; copied: boolean }> {
  state = { error: null as Error | null, copied: false }

  static getDerivedStateFromError(error: Error) {
    return { error, copied: false }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught Lume UV interface error', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    const portuguese = navigator.language.toLowerCase().startsWith('pt')
    const diagnostics = JSON.stringify({
      product: 'Lume UV',
      stage: 'uncaught-interface-error',
      recordedAt: new Date().toISOString(),
      message: this.state.error.message,
      stack: this.state.error.stack ?? null,
      userAgent: navigator.userAgent,
      url: window.location.href,
    }, null, 2)
    return (
      <div className="error-modal-backdrop">
        <section className="error-modal" role="alertdialog" aria-modal="true" aria-labelledby="fatal-error-title">
          <div className="error-modal-icon" aria-hidden="true">!</div>
          <div className="error-modal-copy">
            <p className="section-eyebrow">uncaught-interface-error</p>
            <h2 id="fatal-error-title">{portuguese ? 'O aplicativo encontrou um erro' : 'The application encountered an error'}</h2>
            <p>{portuguese ? 'A tela foi interrompida com segurança. Copie os detalhes abaixo para depuração.' : 'The screen stopped safely. Copy the details below for debugging.'}</p>
          </div>
          <details open><summary>{portuguese ? 'Detalhes de diagnóstico' : 'Diagnostic details'}</summary><pre>{diagnostics}</pre></details>
          <div className="error-modal-actions">
            <button type="button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(diagnostics)
                this.setState({ copied: true })
              } catch {
                this.setState({ copied: false })
              }
            }}>{this.state.copied ? (portuguese ? 'Copiado' : 'Copied') : (portuguese ? 'Copiar diagnóstico' : 'Copy diagnostics')}</button>
            <button type="button" className="primary" onClick={() => window.location.reload()}>{portuguese ? 'Recarregar aplicativo' : 'Reload application'}</button>
          </div>
        </section>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary><App /></RootErrorBoundary>
  </StrictMode>,
)

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

type ThemeMode = 'dark' | 'light'

interface AppSettingsValue {
  theme: ThemeMode
  toggleTheme: () => void
  helpOpen: boolean
  setHelpOpen: (open: boolean) => void
}

const AppSettingsContext = createContext<AppSettingsValue | null>(null)

export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return window.localStorage.getItem('obrafacil-theme') === 'light' ? 'light' : 'dark'
    } catch {
      return 'dark'
    }
  })
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    try {
      window.localStorage.setItem('obrafacil-theme', theme)
    } catch {
      // The theme still works for this session when storage is unavailable.
    }
  }, [theme])

  const value = useMemo<AppSettingsValue>(() => ({
    theme,
    toggleTheme: () => setTheme((current) => current === 'dark' ? 'light' : 'dark'),
    helpOpen,
    setHelpOpen,
  }), [theme, helpOpen])

  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>
}

export function useAppSettings() {
  const context = useContext(AppSettingsContext)
  if (!context) throw new Error('useAppSettings deve ser usado dentro de AppSettingsProvider')
  return context
}

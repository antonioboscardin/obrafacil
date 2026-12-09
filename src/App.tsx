import { Routes, Route } from 'react-router'
import { AuthProvider } from './contexts/AuthContext'
import { AppSettingsProvider } from './contexts/AppSettingsContext'
import { ServiceCategoriesProvider } from './contexts/ServiceCategoriesContext'
import HelpCenter from './components/HelpCenter'
import PwaExperience from './components/PwaExperience'
import { Toaster } from './components/ui/sonner'
import Home from './pages/Home'
import AdminConsole from './pages/AdminConsole'

export default function App() {
  return (
    <AppSettingsProvider>
      <ServiceCategoriesProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/admin" element={<AdminConsole />} />
          </Routes>
        </AuthProvider>
      </ServiceCategoriesProvider>
      <HelpCenter />
      <Toaster richColors closeButton position="top-right" />
      <PwaExperience />
    </AppSettingsProvider>
  )
}

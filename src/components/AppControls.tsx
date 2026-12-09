import { useEffect, useState } from 'react'
import { CircleHelp, Moon, ShieldCheck, Sun } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAppSettings } from '../contexts/AppSettingsContext'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

export default function AppControls() {
  const { theme, toggleTheme, setHelpOpen } = useAppSettings()
  const { session } = useAuth()
  const navigate = useNavigate()
  const [isAdmin, setIsAdmin] = useState(false)
  const nextTheme = theme === 'dark' ? 'claro' : 'escuro'

  useEffect(() => {
    let active = true
    const checkAdmin = async () => {
      if (!session?.user.id) {
        setIsAdmin(false)
        return
      }
      const { data, error } = await supabase.rpc('eh_admin_obrafacil')
      if (active) setIsAdmin(!error && Boolean(data))
    }
    void checkAdmin()
    return () => { active = false }
  }, [session?.user.id])

  return <div className="flex items-center gap-2">
    {isAdmin && <button type="button" onClick={() => navigate('/admin')} className="app-control-button" aria-label="Abrir painel administrativo" title="Painel administrativo">
      <ShieldCheck size={18} />
    </button>}
    <button type="button" onClick={() => setHelpOpen(true)} className="app-control-button" aria-label="Abrir Central de Ajuda" title="Central de Ajuda">
      <CircleHelp size={18} />
    </button>
    <button type="button" onClick={() => { toggleTheme(); toast.success(`Tema ${nextTheme} ativado.`) }} className="app-control-button" aria-label={`Ativar tema ${nextTheme}`} title={`Ativar tema ${nextTheme}`}>
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  </div>
}

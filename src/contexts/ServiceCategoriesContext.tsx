import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { legacyServiceCategories, registerServiceCategoryLabels, type ServiceCategoryOption } from '../lib/service-categories'

interface ServiceCategoriesContextValue {
  categories: ServiceCategoryOption[]
  loading: boolean
  error: string | null
}

const ServiceCategoriesContext = createContext<ServiceCategoriesContextValue | null>(null)

export function ServiceCategoriesProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<ServiceCategoryOption[]>(legacyServiceCategories)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const loadCategories = async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('categorias_servico')
          .select('slug, nome, grupo, descricao')
          .eq('ativo', true)
          .order('ordem', { ascending: true })
        if (!active) return
        if (queryError) {
          setError('O catálogo ampliado ainda não foi instalado no Supabase. Mostrando as três categorias atuais.')
          return
        }
        if (data?.length) {
          const nextCategories = data as ServiceCategoryOption[]
          registerServiceCategoryLabels(nextCategories)
          setCategories(nextCategories)
        } else {
          setError('O catálogo está sem categorias ativas. Ative pelo menos uma especialidade no banco de dados.')
        }
      } catch {
        if (active) setError('Não foi possível carregar o catálogo. Confira sua conexão e tente novamente.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadCategories()

    return () => { active = false }
  }, [])

  const value = useMemo(() => ({ categories, loading, error }), [categories, loading, error])
  return <ServiceCategoriesContext.Provider value={value}>{children}</ServiceCategoriesContext.Provider>
}

export function useServiceCategories() {
  const value = useContext(ServiceCategoriesContext)
  if (!value) throw new Error('useServiceCategories precisa ser usado dentro de ServiceCategoriesProvider.')
  return value
}

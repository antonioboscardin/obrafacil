import { useEffect, useState } from 'react'
import { brazilianStates, fetchBrazilianCities } from '../lib/brasil'

export default function BrazilLocationFields({
  state,
  city,
  onStateChange,
  onCityChange,
  prefix,
  required = true,
  className = '',
}: {
  state: string
  city: string
  onStateChange: (state: string) => void
  onCityChange: (city: string) => void
  prefix: string
  required?: boolean
  className?: string
}) {
  const [cityOptions, setCityOptions] = useState<{ uf: string; cities: string[]; failed: boolean }>({ uf: '', cities: [], failed: false })

  useEffect(() => {
    if (!state) return
    const controller = new AbortController()
    fetchBrazilianCities(state, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setCityOptions({ uf: state, cities: items, failed: false }) })
      .catch(() => { if (!controller.signal.aborted) setCityOptions({ uf: state, cities: [], failed: true }) })
    return () => controller.abort()
  }, [state])

  const listId = `${prefix}-municipios`
  const cities = cityOptions.uf === state ? cityOptions.cities : []
  const loadError = cityOptions.uf === state && cityOptions.failed
  return <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>
    <label className="block">
      <span className="field-label">Estado (UF)</span>
      <select required={required} autoComplete="address-level1" value={state} onChange={(event) => onStateChange(event.target.value)} className="form-control mt-2">
        <option value="">Selecione a UF</option>
        {brazilianStates.map((item) => <option key={item.uf} value={item.uf}>{item.uf} · {item.name}</option>)}
      </select>
    </label>
    <label className="block">
      <span className="field-label">Cidade</span>
      <input required={required} minLength={2} maxLength={100} autoComplete="address-level2" list={listId} value={city} onChange={(event) => onCityChange(event.target.value)} className="form-control mt-2" placeholder={state ? 'Escolha uma sugestão ou digite a cidade' : 'Selecione a UF primeiro'} />
      <datalist id={listId}>{cities.map((municipality) => <option key={municipality} value={municipality} />)}</datalist>
      {state && !cities.length && !loadError && <small className="mt-1 block text-ink-3">Carregando sugestões de municípios…</small>}
      {loadError && <small className="mt-1 block text-ink-3">Sugestões indisponíveis; você ainda pode digitar a cidade.</small>}
    </label>
  </div>
}

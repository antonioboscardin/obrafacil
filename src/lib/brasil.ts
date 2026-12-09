export const brazilianStates = [
  { uf: 'AC', name: 'Acre', ibgeId: 12 },
  { uf: 'AL', name: 'Alagoas', ibgeId: 27 },
  { uf: 'AP', name: 'Amapá', ibgeId: 16 },
  { uf: 'AM', name: 'Amazonas', ibgeId: 13 },
  { uf: 'BA', name: 'Bahia', ibgeId: 29 },
  { uf: 'CE', name: 'Ceará', ibgeId: 23 },
  { uf: 'DF', name: 'Distrito Federal', ibgeId: 53 },
  { uf: 'ES', name: 'Espírito Santo', ibgeId: 32 },
  { uf: 'GO', name: 'Goiás', ibgeId: 52 },
  { uf: 'MA', name: 'Maranhão', ibgeId: 21 },
  { uf: 'MT', name: 'Mato Grosso', ibgeId: 51 },
  { uf: 'MS', name: 'Mato Grosso do Sul', ibgeId: 50 },
  { uf: 'MG', name: 'Minas Gerais', ibgeId: 31 },
  { uf: 'PA', name: 'Pará', ibgeId: 15 },
  { uf: 'PB', name: 'Paraíba', ibgeId: 25 },
  { uf: 'PR', name: 'Paraná', ibgeId: 41 },
  { uf: 'PE', name: 'Pernambuco', ibgeId: 26 },
  { uf: 'PI', name: 'Piauí', ibgeId: 22 },
  { uf: 'RJ', name: 'Rio de Janeiro', ibgeId: 33 },
  { uf: 'RN', name: 'Rio Grande do Norte', ibgeId: 24 },
  { uf: 'RS', name: 'Rio Grande do Sul', ibgeId: 43 },
  { uf: 'RO', name: 'Rondônia', ibgeId: 11 },
  { uf: 'RR', name: 'Roraima', ibgeId: 14 },
  { uf: 'SC', name: 'Santa Catarina', ibgeId: 42 },
  { uf: 'SP', name: 'São Paulo', ibgeId: 35 },
  { uf: 'SE', name: 'Sergipe', ibgeId: 28 },
  { uf: 'TO', name: 'Tocantins', ibgeId: 17 },
] as const

const municipalityCache = new Map<string, string[]>()

export async function fetchBrazilianCities(uf: string, signal?: AbortSignal) {
  const state = brazilianStates.find((item) => item.uf === uf.toUpperCase())
  if (!state) return []
  const cached = municipalityCache.get(state.uf)
  if (cached) return cached

  const response = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${state.ibgeId}/municipios?orderBy=nome`, { signal })
  if (!response.ok) throw new Error('A lista de municípios está temporariamente indisponível.')
  const municipalities = await response.json() as { nome?: string }[]
  const names = municipalities.map((municipality) => municipality.nome).filter((name): name is string => Boolean(name))
  municipalityCache.set(state.uf, names)
  return names
}

export function formatBrazilLocation(city?: string | null, state?: string | null) {
  return [city?.trim(), state?.trim()?.toUpperCase()].filter(Boolean).join(' / ')
}

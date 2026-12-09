import type { ServiceCategory } from './obrafacil'

export type ServiceComplexity = 'simples' | 'media' | 'alta'

export interface CostEstimate {
  min: number
  max: number
  example: string
}

export const serviceComplexities: { value: ServiceComplexity; label: string; description: string }[] = [
  { value: 'simples', label: 'Simples', description: 'Um reparo pontual, com acesso fácil.' },
  { value: 'media', label: 'Média', description: 'Mais de uma etapa ou reparo parcial.' },
  { value: 'alta', label: 'Alta', description: 'Serviço maior, várias etapas ou estrutura envolvida.' },
]

export const costEstimates: Partial<Record<ServiceCategory, Record<ServiceComplexity, CostEstimate>>> = {
  encanador: {
    simples: { min: 80, max: 200, example: 'troca de torneira ou reparo simples' },
    media: { min: 200, max: 600, example: 'reparos hidráulicos em mais de um ponto' },
    alta: { min: 400, max: 1200, example: 'vazamento embutido ou intervenção maior' },
  },
  eletricista: {
    simples: { min: 40, max: 200, example: 'troca de tomada, interruptor ou disjuntor' },
    media: { min: 180, max: 1000, example: 'reparo parcial de circuito ou vários pontos' },
    alta: { min: 800, max: 4500, example: 'revisão ampla ou instalação elétrica residencial' },
  },
  pedreiro: {
    simples: { min: 150, max: 450, example: 'pequeno reparo ou diária curta de mão de obra' },
    media: { min: 500, max: 1700, example: 'assentamento, alvenaria ou reparo de porte médio' },
    alta: { min: 1500, max: 5000, example: 'serviço de alvenaria ou acabamento com várias etapas' },
  },
}

export function formatEstimateCurrency(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value)
}

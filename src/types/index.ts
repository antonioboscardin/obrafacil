export type Role = 'cliente' | 'profissional'

export type OrderStatus =
  | 'orcamento_pendente'
  | 'orcamento_recebido'
  | 'aguardando_pagamento'
  | 'pago'
  | 'a_caminho'
  | 'em_servico'
  | 'aguardando_codigo'
  | 'concluido'
  | 'em_disputa'
  | 'disputa_resolvida'
  | 'cancelado'

export interface Category {
  id: string
  label: string
  icon: string
  min: number
  max: number
}

export interface Review {
  author: string
  stars: number
  text: string
}

export interface Professional {
  id: string
  name: string
  initials: string
  categoryId: string
  categoryLabel: string
  rating: number
  jobs: number
  distance: number
  online: boolean
  priceMin: number
  priceMax: number
  years: number
  verified: boolean
  completion: number
  specialties: string[]
  bio: string
  reviews: Review[]
}

export interface Material {
  id: string
  name: string
  store: string
  price: number
  unit: string
  icon: string
}

export interface CartItem {
  materialId: string
  qty: number
}

export interface Quote {
  labor: number
  material: number
  note: string
}

export interface TimelineEvent {
  label: string
  time: string
}

export interface Dispute {
  reason: string
  description: string
  outcome?: string
  outcomeDetail?: string
}

export interface Order {
  id: string
  number: number
  clientName: string
  proId: string
  categoryId: string
  description: string
  address: string
  when: string
  status: OrderStatus
  code: string
  quote?: Quote
  timeline: TimelineEvent[]
  createdAt: string
  rating?: number
  dispute?: Dispute
  photoDone?: boolean
  kind: 'servico' | 'material'
  items?: { name: string; qty: number; price: number }[]
  total?: number
}

export interface AppNotification {
  id: number
  text: string
  time: string
  read: boolean
}

export interface Screen {
  name: string
  params?: Record<string, string | number | undefined>
}

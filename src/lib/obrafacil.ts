import { supabase } from './supabase'

export type AccountType = 'cliente' | 'profissional'
// Slugs do catálogo no Supabase. A lista é de dados, não um union fixo no app.
export type ServiceCategory = string

export interface Profile {
  id: string
  tipo: AccountType
  nome: string | null
  telefone: string | null
  estado: string | null
  cidade: string
  created_at: string
}

export interface Professional {
  id: string
  user_id: string
  categoria: ServiceCategory
  categorias?: ServiceCategory[]
  areas_atendimento?: ProfessionalServiceArea[]
  descricao: string | null
  avaliacao: number
  total_servicos: number
  disponivel: boolean
  created_at: string
  profiles?: Pick<Profile, 'nome' | 'cidade' | 'estado'> | null
  avaliacoes?: { nota: number; comentario: string | null; created_at: string }[]
}

export interface ProfessionalServiceArea {
  estado: string
  cidade: string
}

export interface ServiceRequest {
  id: string
  cliente_id: string
  categoria: string
  descricao: string
  estado: string | null
  cidade: string | null
  profissional_preferido_id: string | null
  localizacao: string
  urgencia: 'normal' | 'urgente'
  modo_atendimento: 'rapido' | 'comparar'
  status: string
  created_at: string
}

export interface Quote {
  id: string
  pedido_id: string
  profissional_id: string
  valor: number
  valor_hora: number | null
  horas_estimadas: number | null
  custo_materiais: number | null
  custo_deslocamento: number | null
  prazo: string
  descricao: string
  data_agendamento_proposto: string | null
  validade_em: string | null
  status: 'pendente' | 'aceito' | 'recusado'
  created_at: string
  profissionais?: Professional | null
}

export interface HistoricalQuoteEstimate {
  nivel: 'cidade' | 'estado' | 'Brasil'
  amostra: number
  valor_medio: number
  valor_minimo: number
  valor_maximo: number
  valor_hora_media: number | null
}

export interface ServiceRecord {
  id: string
  pedido_id: string
  orcamento_id: string
  valor_retido: number | null
  status: 'agendado' | 'em_execucao' | 'aguardando_confirmacao' | 'concluido' | string
  data_agendamento: string | null
  data_conclusao: string | null
  created_at: string
  pedidos?: ServiceRequest | null
  orcamentos?: Pick<Quote, 'valor' | 'prazo' | 'descricao'> | null
}

export interface RequestMessage {
  id: string
  pedido_id: string
  remetente_id: string
  conteudo: string
  anexo_path: string | null
  anexo_nome: string | null
  anexo_mime: string | null
  created_at: string
}

export interface AppNotification {
  id: string
  usuario_id: string
  pedido_id: string | null
  tipo: 'pedido' | 'orcamento' | 'mensagem' | 'servico'
  titulo: string
  descricao: string
  lida: boolean
  created_at: string
}

export interface ConversationRequest extends ServiceRequest {
  conversationId: string
  profissional_id: string
  counterpartName: string
  counterpartUserId: string
}

export interface ServiceReview {
  id: string
  nota: number
  comentario: string | null
}

export interface SupportCase {
  id: string
  pedido_id: string
  solicitante_id: string
  assunto: string
  detalhes: string
  status: 'aberto' | 'em_analise' | 'resolvido' | 'cancelado'
  created_at: string
  resolvido_at: string | null
  cancelado_at: string | null
}

export async function loadProfile(userId: string) {
  const { data, error } = await supabase.rpc('perfil_atual')

  if (error) {
    if (error.code !== 'PGRST202' && error.code !== '42883') throw error
    const { data: legacyProfile, error: legacyError } = await supabase
      .from('profiles')
      .select('id, tipo, nome, estado, cidade, created_at')
      .eq('id', userId)
      .maybeSingle()
    if (legacyError) throw legacyError
    return legacyProfile ? { ...legacyProfile, telefone: null } as Profile : null
  }
  const profile = data as Profile | null
  return profile?.id === userId ? profile : null
}

export async function updateProfileDetails(userId: string, input: { nome: string; telefone: string; estado: string; cidade: string }) {
  const { error } = await supabase
    .from('profiles')
    .update({ nome: input.nome.trim(), telefone: input.telefone.trim(), estado: input.estado.trim().toUpperCase(), cidade: input.cidade.trim() })
    .eq('id', userId)
  if (error) throw error
  const updatedProfile = await loadProfile(userId)
  if (!updatedProfile) throw new Error('Não foi possível carregar o perfil atualizado.')
  return updatedProfile
}

export async function createRequest(input: {
  clienteId: string
  categoria: ServiceCategory
  descricao: string
  estado: string
  cidade: string
  profissionalPreferidoId?: string | null
  localizacao: string
  urgencia: 'normal' | 'urgente'
  modoAtendimento: 'rapido' | 'comparar'
}) {
  const { data, error } = await supabase
    .from('pedidos')
    .insert({
      cliente_id: input.clienteId,
      profissional_preferido_id: input.profissionalPreferidoId ?? null,
      categoria: input.categoria,
      descricao: input.descricao,
      estado: input.estado.trim().toUpperCase(),
      cidade: input.cidade.trim(),
      localizacao: input.localizacao,
      urgencia: input.urgencia,
      modo_atendimento: input.modoAtendimento,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as ServiceRequest
}

export async function uploadRequestPhotos(request: ServiceRequest, files: File[]) {
  validateRequestPhotos(files)

  const uploadedPaths: string[] = []
  for (const file of files) {
    const extension = file.type === 'image/png' ? 'png' : 'jpg'
    const path = `${request.id}/${request.cliente_id}/${crypto.randomUUID()}.${extension}`
    const { error } = await supabase.storage
      .from('obrafacil-pedidos')
      .upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false })
    if (error) {
      if (uploadedPaths.length) {
        await supabase.storage.from('obrafacil-pedidos').remove(uploadedPaths)
      }
      throw error
    }
    uploadedPaths.push(path)
  }
}

export function validateRequestPhotos(files: File[]) {
  if (files.length > 3) throw new Error('Você pode anexar até 3 fotos por pedido.')
  for (const file of files) {
    if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('Use somente imagens JPG ou PNG.')
    if (file.size > 10 * 1024 * 1024) throw new Error('Cada foto deve ter no máximo 10 MB.')
  }
}

export async function listRequestPhotos(requestId: string, clientId: string) {
  const { data, error } = await supabase.storage
    .from('obrafacil-pedidos')
    .list(`${requestId}/${clientId}`, { limit: 10, sortBy: { column: 'name', order: 'asc' } })

  if (error) throw error
  const files = (data ?? []).filter((item) => item.id && item.name)
  const signed = await Promise.all(files.map(async (file) => {
    const path = `${requestId}/${clientId}/${file.name}`
    const { data: signedData, error: signedError } = await supabase.storage
      .from('obrafacil-pedidos')
      .createSignedUrl(path, 60 * 10)
    if (signedError) throw signedError
    return { name: file.name, url: signedData.signedUrl }
  }))
  return signed
}

export async function listClientRequests(userId: string) {
  const { data, error } = await supabase
    .from('pedidos')
    .select('*, orcamentos(count)')
    .eq('cliente_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data as (ServiceRequest & { orcamentos: { count: number }[] })[]
}

export async function cancelClientRequest(requestId: string) {
  const { data, error } = await supabase.rpc('cancelar_pedido_cliente', {
    p_pedido_id: requestId,
  })

  if (error) throw error
  return data as boolean
}

export async function listConversationRequests(userId: string, accountType: AccountType, professionalId?: string) {
  if (accountType === 'cliente') {
    const { data, error } = await supabase
      .from('pedidos')
      .select('*, orcamentos(count)')
      .eq('cliente_id', userId)
      .order('created_at', { ascending: false })
    if (error) throw error

    const requests = (data ?? []).filter((request) => (request.orcamentos?.[0]?.count ?? 0) > 0)
    const requestsById = new Map(requests.map((request) => [request.id, request]))
    if (requests.length) {
      const { data: quoteRows, error: quoteError } = await supabase
        .from('orcamentos')
        .select('pedido_id, profissional_id, status, profissionais(user_id, profiles(nome))')
        .in('pedido_id', requests.map((request) => request.id))
        .in('status', ['pendente', 'aceito'])
      if (quoteError) throw quoteError
      type ProfessionalNameJoin = { user_id: string; profiles: { nome: string | null } | { nome: string | null }[] | null }
      type QuoteNameRow = { pedido_id: string; profissional_id: string; profissionais: ProfessionalNameJoin | ProfessionalNameJoin[] | null }
      const conversations: ConversationRequest[] = []
      for (const row of (quoteRows ?? []) as unknown as QuoteNameRow[]) {
        const request = requestsById.get(row.pedido_id)
        if (!request) continue
        const professional = Array.isArray(row.profissionais) ? row.profissionais[0] : row.profissionais
        const profile = professional?.profiles
        const firstName = Array.isArray(profile) ? profile[0]?.nome : profile?.nome
        conversations.push({
          ...request,
          conversationId: `${request.id}:${row.profissional_id}`,
          profissional_id: row.profissional_id,
          counterpartName: firstName || 'Profissional',
          counterpartUserId: professional?.user_id ?? '',
        })
      }
      return conversations
    }
    return [] as ConversationRequest[]
  }

  if (!professionalId) return [] as ConversationRequest[]
  const { data: quoteRows, error: quoteError } = await supabase
    .from('orcamentos')
    .select('pedido_id, profissional_id')
    .eq('profissional_id', professionalId)
    .in('status', ['pendente', 'aceito'])
  if (quoteError) throw quoteError
  const professionalQuotes = (quoteRows ?? []) as unknown as { pedido_id: string; profissional_id: string }[]
  const requestIds = [...new Set(professionalQuotes.map((quote) => quote.pedido_id))]
  if (!requestIds.length) return [] as ConversationRequest[]

  const { data, error } = await supabase
    .from('pedidos')
    .select('*')
    .in('id', requestIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((request) => ({
    ...request,
    conversationId: `${request.id}:${professionalId}`,
    profissional_id: professionalId,
    counterpartName: 'Cliente',
    counterpartUserId: request.cliente_id,
  })) as ConversationRequest[]
}

export async function listMessages(requestId: string, professionalId: string) {
  const { data, error } = await supabase
    .from('mensagens')
    .select('id, pedido_id, profissional_id, remetente_id, conteudo, anexo_path, anexo_nome, anexo_mime, created_at')
    .eq('pedido_id', requestId)
    .eq('profissional_id', professionalId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as RequestMessage[]
}

export const CHAT_ATTACHMENT_MAX_SIZE = 6 * 1024 * 1024
const chatAttachmentTypes = ['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm', 'video/mp4', 'video/webm', 'video/quicktime']

export function validateChatAttachment(file: File) {
  if (!chatAttachmentTypes.includes(file.type)) throw new Error('Use uma foto JPG, PNG ou WebP, um áudio MP3, M4A, OGG ou WebM, ou um vídeo MP4, WebM ou MOV.')
  if (file.size > CHAT_ATTACHMENT_MAX_SIZE) throw new Error('Cada anexo do chat deve ter no máximo 6 MB.')
}

export async function sendMessage(requestId: string, professionalId: string, senderId: string, content: string, attachment?: File | null) {
  const cleanContent = content.trim()
  if (!cleanContent && !attachment) throw new Error('Escreva uma mensagem ou escolha um anexo.')
  if (cleanContent.length > 2000) throw new Error('A mensagem deve ter no máximo 2.000 caracteres.')
  let attachmentPath: string | null = null
  if (attachment) {
    validateChatAttachment(attachment)
    const safeName = attachment.name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-100) || 'anexo'
    attachmentPath = `${requestId}/${professionalId}/${senderId}/${crypto.randomUUID()}-${safeName}`
    const { error: uploadError } = await supabase.storage
      .from('obrafacil-chat')
      .upload(attachmentPath, attachment, { cacheControl: '3600', contentType: attachment.type, upsert: false })
    if (uploadError) throw uploadError
  }
  const { data, error } = await supabase
    .from('mensagens')
    .insert({ pedido_id: requestId, profissional_id: professionalId, remetente_id: senderId, conteudo: cleanContent, anexo_path: attachmentPath, anexo_nome: attachment?.name ?? null, anexo_mime: attachment?.type ?? null })
    .select('id, pedido_id, profissional_id, remetente_id, conteudo, anexo_path, anexo_nome, anexo_mime, created_at')
    .single()
  if (error) {
    if (attachmentPath) await supabase.storage.from('obrafacil-chat').remove([attachmentPath])
    throw error
  }
  return data as RequestMessage
}

export async function createChatAttachmentUrl(path: string) {
  const { data, error } = await supabase.storage.from('obrafacil-chat').createSignedUrl(path, 60 * 10)
  if (error) throw error
  return data.signedUrl
}

export async function listNotifications(userId: string) {
  const { data, error } = await supabase
    .from('notificacoes')
    .select('id, usuario_id, pedido_id, tipo, titulo, descricao, lida, created_at')
    .eq('usuario_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return (data ?? []) as AppNotification[]
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const { error } = await supabase
    .from('notificacoes')
    .update({ lida: true })
    .eq('id', notificationId)
    .eq('usuario_id', userId)
  if (error) throw error
}

export async function markAllNotificationsRead(userId: string) {
  const { error } = await supabase
    .from('notificacoes')
    .update({ lida: true })
    .eq('usuario_id', userId)
    .eq('lida', false)
  if (error) throw error
}

export async function listOpenRequests(categories?: ServiceCategory[], estado?: string | null, cidade?: string | null, professionalId?: string) {
  let query = supabase
    .from('pedidos')
    .select('*')
    .eq('status', 'aberto')
    .order('urgencia', { ascending: false })
    .order('modo_atendimento', { ascending: true })
    .order('created_at', { ascending: false })

  if (categories) {
    if (!categories.length) return []
    query = query.in('categoria', categories)
  }
  // Para profissionais, RLS decide a cobertura conforme os municípios
  // cadastrados; os parâmetros de localização ficam como filtro para clientes.
  if (!professionalId && estado) query = query.eq('estado', estado.toUpperCase())
  if (!professionalId && cidade) query = query.ilike('cidade', cidade)
  if (professionalId) query = query.or(`profissional_preferido_id.is.null,profissional_preferido_id.eq.${professionalId}`)

  const { data, error } = await query
  if (error) throw error
  return data as ServiceRequest[]
}

export async function listProfessionals() {
  const { data, error } = await supabase
    .from('profissionais')
    .select('*, profiles(nome, cidade, estado), avaliacoes(nota, comentario, created_at), profissional_categorias(categoria_slug), profissional_areas_atendimento(estado, cidade)')
    .order('avaliacao', { ascending: false })

  if (error?.code === 'PGRST200') {
    const categorized = await supabase
      .from('profissionais')
      .select('*, profiles(nome, cidade, estado), avaliacoes(nota, comentario, created_at), profissional_categorias(categoria_slug)')
      .order('avaliacao', { ascending: false })
    if (!categorized.error) return (categorized.data ?? []).map((row) => professionalWithCategories(row))
    if (categorized.error.code !== 'PGRST200') throw categorized.error
    const legacy = await supabase
      .from('profissionais')
      .select('*, profiles(nome, cidade, estado), avaliacoes(nota, comentario, created_at)')
      .order('avaliacao', { ascending: false })
    if (legacy.error) throw legacy.error
    return (legacy.data ?? []).map((row) => professionalWithCategories(row))
  }
  if (error) throw error
  return (data ?? []).map((row) => professionalWithCategories(row))
}

type ProfessionalCategoryJoin = { categoria_slug: string }
type ProfessionalRowWithCategories = Professional & {
  profissional_categorias?: ProfessionalCategoryJoin[] | null
  profissional_areas_atendimento?: ProfessionalServiceArea[] | null
}

function professionalWithCategories(row: unknown): Professional {
  const professional = row as ProfessionalRowWithCategories
  const categorias = professional.profissional_categorias?.map((item) => item.categoria_slug) ?? []
  return {
    ...professional,
    categorias: categorias.length ? categorias : professional.categoria ? [professional.categoria] : [],
    areas_atendimento: professional.profissional_areas_atendimento ?? [],
  }
}

export async function listProfessionalServiceAreas() {
  const { data, error } = await supabase.rpc('listar_areas_atendimento_profissional')
  if (error) throw error
  return (data ?? []) as ProfessionalServiceArea[]
}

export async function saveProfessionalServiceAreas(areas: ProfessionalServiceArea[]) {
  if (areas.length > 30) throw new Error('Selecione no máximo 30 municípios para atendimento.')
  const { error } = await supabase.rpc('salvar_areas_atendimento_profissional', {
    p_areas: areas.map((area) => ({ estado: area.estado.toUpperCase(), cidade: area.cidade.trim() })),
  })
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    throw new Error('A cobertura por municípios ainda precisa ser instalada no Supabase.')
  }
  if (error) throw error
}

export async function getHistoricalQuoteEstimate(category: ServiceCategory, estado?: string | null, cidade?: string | null) {
  const { data, error } = await supabase.rpc('estimativa_precos_obrafacil', {
    p_categoria: category,
    p_estado: estado?.trim().toUpperCase() || null,
    p_cidade: cidade?.trim() || null,
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null
    throw error
  }
  const row = Array.isArray(data) ? data[0] : data
  return row ? row as HistoricalQuoteEstimate : null
}

export async function listProfessionalQuoteStats(professionalId: string) {
  const { data, error } = await supabase
    .from('orcamentos')
    .select('status')
    .eq('profissional_id', professionalId)
  if (error) throw error
  const quotes = data ?? []
  return {
    enviados: quotes.length,
    aceitos: quotes.filter((quote) => quote.status === 'aceito').length,
  }
}

export async function listClientFavoriteProfessionalIds(clientId: string) {
  const { data, error } = await supabase
    .from('profissionais_favoritos')
    .select('profissional_id')
    .eq('cliente_id', clientId)
  if (error) throw error
  return (data ?? []).map((favorite) => favorite.profissional_id as string)
}

export async function listCompletedProfessionalIds(requestIds: string[]) {
  if (!requestIds.length) return [] as string[]
  const { data, error } = await supabase
    .from('servicos')
    .select('orcamentos(profissional_id)')
    .in('pedido_id', requestIds)
    .eq('status', 'concluido')
  if (error) throw error
  type ProfessionalJoin = { profissional_id: string }
  type ServiceProfessionalRow = { orcamentos: ProfessionalJoin | ProfessionalJoin[] | null }
  const rows = (data ?? []) as unknown as ServiceProfessionalRow[]
  return [...new Set(rows.flatMap((row) => {
    const quote = Array.isArray(row.orcamentos) ? row.orcamentos[0] : row.orcamentos
    return quote?.profissional_id ? [quote.profissional_id] : []
  }))]
}

export async function setFavoriteProfessional(clientId: string, professionalId: string, favorite: boolean) {
  const query = supabase.from('profissionais_favoritos')
  const { error } = favorite
    ? await query.insert({ cliente_id: clientId, profissional_id: professionalId })
    : await query.delete().eq('cliente_id', clientId).eq('profissional_id', professionalId)
  if (error) throw error
}

export async function loadOwnProfessional(userId: string) {
  const { data, error } = await supabase
    .from('profissionais')
    .select('*, profissional_categorias(categoria_slug)')
    .eq('user_id', userId)
    .maybeSingle()

  if (error?.code === 'PGRST200') {
    const legacy = await supabase
      .from('profissionais')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()
    if (legacy.error) throw legacy.error
    return legacy.data ? professionalWithCategories(legacy.data) : null
  }
  if (error) throw error
  return data ? professionalWithCategories(data) : null
}

export async function updateProfessionalDetails(userId: string, input: { categorias: ServiceCategory[]; descricao: string }) {
  const { error } = await supabase.rpc('atualizar_categorias_profissional', {
    p_categorias: input.categorias,
    p_descricao: input.descricao.trim(),
  })
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    throw new Error('Execute supabase-categorias-migration.sql no Supabase antes de alterar especialidades.')
  }
  if (error) throw error
  const professional = await loadOwnProfessional(userId)
  if (!professional) throw new Error('Não foi possível carregar as especialidades atualizadas.')
  return professional
}

export async function setProfessionalAvailability(professionalId: string, available: boolean) {
  const { error } = await supabase
    .from('profissionais')
    .update({ disponivel: available })
    .eq('id', professionalId)

  if (error) throw error
}

export async function listQuotes(requestId: string) {
  const { data, error } = await supabase
    .from('orcamentos')
    .select('*, profissionais(*, profiles(nome, cidade, estado))')
    .eq('pedido_id', requestId)
    .order('valor', { ascending: true })

  if (error) throw error
  return data as Quote[]
}

export async function createQuote(input: {
  pedidoId: string
  profissionalId: string
  valorHora: number
  horasEstimadas: number
  custoMateriais: number
  custoDeslocamento: number
  prazo: string
  descricao: string
  dataAgendamentoProposto?: string | null
}) {
  const costs = [input.valorHora, input.horasEstimadas, input.custoMateriais, input.custoDeslocamento]
  if (costs.some((value) => !Number.isFinite(value) || value < 0) || input.valorHora <= 0 || input.horasEstimadas <= 0) {
    throw new Error('Informe uma taxa horária e uma estimativa de horas válidas. Os custos adicionais não podem ser negativos.')
  }
  const total = Math.round((input.valorHora * input.horasEstimadas + input.custoMateriais + input.custoDeslocamento) * 100) / 100
  if (total <= 0) throw new Error('O total da proposta precisa ser maior que zero.')
  const { data, error } = await supabase
    .from('orcamentos')
    .insert({
      pedido_id: input.pedidoId,
      profissional_id: input.profissionalId,
      valor: total,
      valor_hora: input.valorHora,
      horas_estimadas: input.horasEstimadas,
      custo_materiais: input.custoMateriais,
      custo_deslocamento: input.custoDeslocamento,
      prazo: input.prazo,
      descricao: input.descricao,
      data_agendamento_proposto: input.dataAgendamentoProposto ?? null,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as Quote
}

export async function acceptQuote(quoteId: string) {
  const { data, error } = await supabase.rpc('aceitar_orcamento', {
    p_orcamento_id: quoteId,
  })

  if (error) throw error
  return data as string
}

export async function loadServiceForRequest(requestId: string) {
  const { data, error } = await supabase
    .from('servicos')
    .select('id, pedido_id, orcamento_id, valor_retido, status, data_agendamento, data_conclusao, created_at')
    .eq('pedido_id', requestId)
    .maybeSingle()

  if (error) throw error
  return data as ServiceRecord | null
}

export async function listProfessionalServices(professionalId: string) {
  const { data: quotes, error: quoteError } = await supabase
    .from('orcamentos')
    .select('id')
    .eq('profissional_id', professionalId)
    .eq('status', 'aceito')

  if (quoteError) throw quoteError
  const quoteIds = (quotes ?? []).map((quote) => quote.id)
  if (!quoteIds.length) return [] as (ServiceRecord & { orcamentos: Pick<Quote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]

  const { data, error } = await supabase
    .from('servicos')
    .select('id, pedido_id, orcamento_id, valor_retido, status, data_agendamento, data_conclusao, created_at, orcamentos(valor, valor_hora, horas_estimadas, custo_materiais, custo_deslocamento, prazo, descricao, data_agendamento_proposto)')
    .in('orcamento_id', quoteIds)
    .order('created_at', { ascending: false })

  if (error) throw error
  type ServiceWithQuote = ServiceRecord & {
    orcamentos?: Pick<Quote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> | Pick<Quote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'>[] | null
  }
  const rows = data as unknown as ServiceWithQuote[]
  return rows.map((service) => ({
    ...service,
    orcamentos: Array.isArray(service.orcamentos) ? service.orcamentos[0] ?? null : service.orcamentos ?? null,
  })) as (ServiceRecord & { orcamentos: Pick<Quote, 'valor' | 'valor_hora' | 'horas_estimadas' | 'custo_materiais' | 'custo_deslocamento' | 'prazo' | 'descricao' | 'data_agendamento_proposto'> })[]
}

export async function getClientConfirmationCode(serviceId: string) {
  const { data, error } = await supabase.rpc('codigo_confirmacao_cliente', {
    p_servico_id: serviceId,
  })
  if (error) throw error
  return data as string
}

export async function getMyReviewForService(serviceId: string) {
  const { data, error } = await supabase
    .from('avaliacoes')
    .select('id, nota, comentario')
    .eq('servico_id', serviceId)
    .maybeSingle()
  if (error) throw error
  return data as ServiceReview | null
}

export async function criarAvaliacao(servicoId: string, profissionalId: string, nota: number, comentario: string) {
  if (!Number.isInteger(nota) || nota < 1 || nota > 5) throw new Error('Escolha uma nota de 1 a 5 estrelas.')
  if (comentario.trim().length > 2000) throw new Error('O depoimento deve ter no máximo 2.000 caracteres.')
  const { error } = await supabase.rpc('criar_avaliacao', {
    p_servico_id: servicoId,
    p_profissional_id: profissionalId,
    p_nota: nota,
    p_comentario: comentario.trim() || null,
  })
  if (error) throw error
}

export async function enviarDenuncia(denunciadoId: string, motivo: string, detalhes: string) {
  const cleanReason = motivo.trim()
  const cleanDetails = detalhes.trim()
  if (!cleanReason) throw new Error('Selecione o motivo da denúncia.')
  if (cleanDetails.length > 2000) throw new Error('Os detalhes devem ter no máximo 2.000 caracteres.')
  const { error } = await supabase.rpc('enviar_denuncia', {
    p_denunciado_id: denunciadoId,
    p_motivo: cleanReason,
    p_detalhes: cleanDetails || null,
  })
  if (error) throw error
}

export async function abrirChamadoSuporte(pedidoId: string, assunto: string, detalhes: string) {
  const cleanSubject = assunto.trim()
  const cleanDetails = detalhes.trim()
  if (cleanSubject.length < 3 || cleanSubject.length > 120) throw new Error('O assunto deve ter entre 3 e 120 caracteres.')
  if (cleanDetails.length < 10 || cleanDetails.length > 2000) throw new Error('Descreva o problema em 10 a 2.000 caracteres.')
  const { data, error } = await supabase.rpc('abrir_chamado_suporte', {
    p_pedido_id: pedidoId,
    p_assunto: cleanSubject,
    p_detalhes: cleanDetails,
  })
  if (error) throw error
  return data as string
}

export async function cancelarChamadoSuporte(chamadoId: string) {
  const { data, error } = await supabase.rpc('cancelar_chamado_suporte', {
    p_chamado_id: chamadoId,
  })
  if (error) throw error
  return Boolean(data)
}

export async function getLatestSupportCase(pedidoId: string) {
  const { data, error } = await supabase
    .from('chamados_suporte')
    .select('id, pedido_id, solicitante_id, assunto, detalhes, status, created_at, resolvido_at, cancelado_at')
    .eq('pedido_id', pedidoId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as SupportCase | null
}

export async function startService(serviceId: string) {
  const { error } = await supabase.rpc('iniciar_servico', { p_servico_id: serviceId })
  if (error) throw error
}

export async function requestServiceConfirmation(serviceId: string) {
  const { error } = await supabase.rpc('solicitar_confirmacao_servico', { p_servico_id: serviceId })
  if (error) throw error
}

export async function validarPinConclusao(servicoId: string, pinDigitado: string) {
  if (!/^\d{4}$/.test(pinDigitado)) throw new Error('Digite o PIN de 4 dígitos informado pelo cliente.')
  const { data, error } = await supabase.rpc('confirmar_conclusao_servico', {
    p_servico_id: servicoId,
    p_codigo: pinDigitado,
  })
  if (error) throw error
  return Boolean(data)
}

export async function confirmServiceCompletion(serviceId: string, code: string) {
  return validarPinConclusao(serviceId, code)
}

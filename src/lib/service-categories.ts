export interface ServiceCategoryOption {
  slug: string
  nome: string
  grupo: string
  descricao: string
}

export const initialServiceCategories: ServiceCategoryOption[] = [
  { slug: 'encanador', nome: 'Encanador', grupo: 'Instalações', descricao: 'Vazamentos, torneiras e instalações' },
  { slug: 'eletricista', nome: 'Eletricista', grupo: 'Instalações', descricao: 'Tomadas, disjuntores e iluminação' },
  { slug: 'pedreiro', nome: 'Pedreiro', grupo: 'Obras e reformas', descricao: 'Reparos, reformas e alvenaria' },
  { slug: 'pintor', nome: 'Pintor', grupo: 'Acabamento', descricao: 'Pintura interna e externa' },
  { slug: 'azulejista', nome: 'Azulejista e revestimentos', grupo: 'Acabamento', descricao: 'Pisos, azulejos, rejunte e revestimentos' },
  { slug: 'gesseiro', nome: 'Gesseiro', grupo: 'Acabamento', descricao: 'Forros, sancas e reparos em gesso' },
  { slug: 'drywall', nome: 'Instalador de drywall', grupo: 'Acabamento', descricao: 'Paredes e forros em drywall' },
  { slug: 'telhadista', nome: 'Telhadista', grupo: 'Telhado e impermeabilização', descricao: 'Reparo e instalação de telhados' },
  { slug: 'calheiro', nome: 'Instalador de calhas', grupo: 'Telhado e impermeabilização', descricao: 'Calhas, rufos e condutores' },
  { slug: 'impermeabilizador', nome: 'Impermeabilizador', grupo: 'Telhado e impermeabilização', descricao: 'Proteção contra infiltrações e umidade' },
  { slug: 'marceneiro', nome: 'Marceneiro', grupo: 'Madeira e móveis', descricao: 'Móveis planejados, reparos e ajustes' },
  { slug: 'carpinteiro', nome: 'Carpinteiro', grupo: 'Madeira e móveis', descricao: 'Estruturas, portas e serviços em madeira' },
  { slug: 'montador_de_moveis', nome: 'Montador de móveis', grupo: 'Madeira e móveis', descricao: 'Montagem, desmontagem e instalação de móveis' },
  { slug: 'serralheiro', nome: 'Serralheiro', grupo: 'Metais e vidros', descricao: 'Portões, grades e estruturas metálicas' },
  { slug: 'soldador', nome: 'Soldador', grupo: 'Metais e vidros', descricao: 'Soldagem e reparo de peças metálicas' },
  { slug: 'vidraceiro', nome: 'Vidraceiro', grupo: 'Metais e vidros', descricao: 'Instalação e reparo de vidros e espelhos' },
  { slug: 'ar_condicionado', nome: 'Ar-condicionado e climatização', grupo: 'Instalações', descricao: 'Instalação, limpeza e manutenção' },
  { slug: 'instalador_eletrodomesticos', nome: 'Instalador de eletrodomésticos', grupo: 'Instalações', descricao: 'Instalação de equipamentos residenciais' },
  { slug: 'chaveiro', nome: 'Chaveiro', grupo: 'Segurança residencial', descricao: 'Chaves, fechaduras e abertura de portas' },
  { slug: 'jardineiro', nome: 'Jardineiro e paisagista', grupo: 'Área externa', descricao: 'Jardins, plantio e manutenção externa' },
  { slug: 'piscineiro', nome: 'Piscineiro', grupo: 'Área externa', descricao: 'Limpeza e manutenção de piscinas' },
  { slug: 'limpeza_pos_obra', nome: 'Limpeza pós-obra', grupo: 'Limpeza', descricao: 'Limpeza pesada após reforma ou construção' },
  { slug: 'dedetizador', nome: 'Dedetizador', grupo: 'Limpeza', descricao: 'Controle de pragas e aplicação especializada' },
  { slug: 'mudanca_frete', nome: 'Mudanças e fretes', grupo: 'Transporte e montagem', descricao: 'Transporte local, carga e descarga' },
]

export const legacyServiceCategories = initialServiceCategories.slice(0, 3)

const knownNames = new Map(initialServiceCategories.map((category) => [category.slug, category.nome]))

export function registerServiceCategoryLabels(categories: ServiceCategoryOption[]) {
  for (const category of categories) knownNames.set(category.slug, category.nome)
}

export function categoryLabel(slug: string, categories?: ServiceCategoryOption[]) {
  const label = categories?.find((category) => category.slug === slug)?.nome
    ?? knownNames.get(slug)
    ?? slug.replace(/[_-]+/g, ' ')
  return label.replace(/(^|\s)\p{L}/gu, (letter) => letter.toLocaleUpperCase('pt-BR'))
}

export function categoryIconKey(category: ServiceCategoryOption) {
  if (category.slug === 'eletricista' || /el[eé]tric/i.test(category.grupo)) return 'electric'
  if (category.slug === 'pedreiro' || /obra|alvenaria/i.test(category.grupo)) return 'construction'
  return 'tools'
}

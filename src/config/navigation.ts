import {
  Clapperboard,
  LayoutDashboard,
  Lightbulb,
  Plug,
  Radar,
  Settings,
  Tv,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  description: string
  end?: boolean
}

export type NavGroup = {
  label: string
  items: NavItem[]
}

export const navigation: NavGroup[] = [
  {
    label: 'Visão geral',
    items: [
      {
        to: '/',
        label: 'Dashboard',
        icon: LayoutDashboard,
        description: 'Panorama do workspace, indicadores e atividade recente.',
        end: true,
      },
    ],
  },
  {
    label: 'Fluxo de trabalho',
    items: [
      {
        to: '/pesquisar',
        label: 'Pesquisar',
        icon: Radar,
        description: 'Nichos, vídeos fora da curva, oportunidades e concorrentes.',
      },
      {
        to: '/criar',
        label: 'Criar',
        icon: Lightbulb,
        description: 'Ideias, temas, títulos, estrutura narrativa e roteiros.',
      },
      {
        to: '/produzir',
        label: 'Produzir',
        icon: Clapperboard,
        description: 'Thumbnail, descrição, tags, hashtags, storyboard e prompts.',
      },
      {
        to: '/integracoes',
        label: 'Integrações',
        icon: Plug,
        description: 'DeepSeek, seis contas Firecrawl, testes de conexão e status.',
      },
    ],
  },
]

export const secondaryNavigation: NavItem[] = [
  {
    to: '/canais',
    label: 'Meus Canais',
    icon: Tv,
    description: 'Canais próprios e concorrentes, configurações por canal e monitoramento.',
  },
  {
    to: '/configuracoes',
    label: 'Configurações',
    icon: Settings,
    description: 'Conta, preferências do workspace e segurança.',
  },
]

export const allNavItems: NavItem[] = [
  ...navigation.flatMap((group) => group.items),
  ...secondaryNavigation,
]

export function findNavItem(pathname: string): NavItem | undefined {
  const sorted = [...allNavItems].sort((a, b) => b.to.length - a.to.length)
  return sorted.find((item) => {
    if (item.to === '/') return pathname === '/'
    return pathname === item.to || pathname.startsWith(`${item.to}/`)
  })
}

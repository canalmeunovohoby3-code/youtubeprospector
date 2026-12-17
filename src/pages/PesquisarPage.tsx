import { Radar, ScanSearch } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { CompetitorsSection } from '@/components/sections/CompetitorsSection'
import { ResearchSection } from '@/components/sections/ResearchSection'
import { useTabParam } from '@/hooks/useTabParam'

const tabs = ['radar', 'concorrentes'] as const
type PesquisarTab = (typeof tabs)[number]

export function PesquisarPage() {
  const [tab, setTab] = useTabParam<PesquisarTab>(tabs, 'radar')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fluxo de trabalho"
        title="Pesquisar"
        description="Pesquisa de nichos e subnichos, vídeos fora da curva, oportunidades e concorrentes em um único workspace."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'radar', label: 'Radar de Mercado', icon: Radar },
          { value: 'concorrentes', label: 'Concorrentes', icon: ScanSearch },
        ]}
      />
      <div className="animate-fade-up">
        {tab === 'radar' ? <ResearchSection /> : <CompetitorsSection />}
      </div>
    </div>
  )
}

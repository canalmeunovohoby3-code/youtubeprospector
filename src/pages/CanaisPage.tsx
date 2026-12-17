import { Activity, Tv } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { ChannelsSection } from '@/components/sections/ChannelsSection'
import { MonitoringSection } from '@/components/sections/MonitoringSection'
import { useTabParam } from '@/hooks/useTabParam'

const tabs = ['canais', 'monitoramento'] as const
type CanaisTab = (typeof tabs)[number]

export function CanaisPage() {
  const [tab, setTab] = useTabParam<CanaisTab>(tabs, 'canais')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sistema"
        title="Meus Canais"
        description="Canais próprios e concorrentes, configurações estratégicas por canal e monitores de acompanhamento."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'canais', label: 'Canais', icon: Tv },
          { value: 'monitoramento', label: 'Monitoramento', icon: Activity },
        ]}
      />
      <div className="animate-fade-up">
        {tab === 'canais' ? <ChannelsSection /> : <MonitoringSection />}
      </div>
    </div>
  )
}

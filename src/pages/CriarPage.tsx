import { Lightbulb, PenLine } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { IdeasSection } from '@/components/sections/IdeasSection'
import { ScriptsSection } from '@/components/sections/ScriptsSection'
import { useTabParam } from '@/hooks/useTabParam'

const tabs = ['ideias', 'roteiros'] as const
type CriarTab = (typeof tabs)[number]

export function CriarPage() {
  const [tab, setTab] = useTabParam<CriarTab>(tabs, 'ideias')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fluxo de trabalho"
        title="Criar"
        description="Laboratório de Ideias e Estúdio de Roteiros: gere e avalie temas, crie títulos e desenvolva a estrutura narrativa e o roteiro completo."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'ideias', label: 'Laboratório de Ideias', icon: Lightbulb },
          { value: 'roteiros', label: 'Estúdio de Roteiros', icon: PenLine },
        ]}
      />
      <div className="animate-fade-up">
        {tab === 'ideias' ? <IdeasSection /> : <ScriptsSection />}
      </div>
    </div>
  )
}

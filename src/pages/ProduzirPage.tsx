import { CalendarRange, Clapperboard, Megaphone } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { PlanningSection } from '@/components/sections/PlanningSection'
import { PublicationSection } from '@/components/sections/PublicationSection'
import { StoryboardSection } from '@/components/sections/StoryboardSection'
import { useTabParam } from '@/hooks/useTabParam'

const tabs = ['publicacao', 'storyboard', 'planejamento'] as const
type ProduzirTab = (typeof tabs)[number]

export function ProduzirPage() {
  const [tab, setTab] = useTabParam<ProduzirTab>(tabs, 'publicacao')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fluxo de trabalho"
        title="Produzir"
        description="Pacote de publicação, prompts de thumbnail, descrição, palavras-chave, tags, hashtags, storyboard com prompts de imagem e planejamento editorial."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'publicacao', label: 'Publicação & Thumbnail', icon: Megaphone },
          { value: 'storyboard', label: 'Storyboard & Prompts', icon: Clapperboard },
          { value: 'planejamento', label: 'Planejamento', icon: CalendarRange },
        ]}
      />
      <div className="animate-fade-up">
        {tab === 'publicacao' ? (
          <PublicationSection />
        ) : tab === 'storyboard' ? (
          <StoryboardSection />
        ) : (
          <PlanningSection />
        )}
      </div>
    </div>
  )
}

import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/useToast'
import { ideaStatusMeta } from '@/lib/labels'
import { emptyToNull, getErrorMessage } from '@/lib/utils'
import { createIdea } from '@/services/supabase/ideas'
import type { ChannelLite } from '@/services/supabase/channels'
import type { ContentIdea } from '@/types/domain'

type IdeaFormModalProps = {
  channels: ChannelLite[]
  onClose: () => void
  onSaved: () => void
}

const statuses = Object.keys(ideaStatusMeta) as ContentIdea['status'][]

export function IdeaFormModal({ channels, onClose, onSaved }: IdeaFormModalProps) {
  const formId = useId()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [channelId, setChannelId] = useState('')
  const [status, setStatus] = useState<ContentIdea['status']>('backlog')
  const [hook, setHook] = useState('')
  const [angle, setAngle] = useState('')
  const [rationale, setRationale] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('Informe o título da ideia.')
      return
    }

    setSaving(true)
    try {
      await createIdea({
        title: cleanTitle,
        channel_id: emptyToNull(channelId),
        status,
        hook: emptyToNull(hook),
        angle: emptyToNull(angle),
        rationale: emptyToNull(rationale),
      })
      toast({ tone: 'success', title: 'Ideia registrada', description: cleanTitle })
      onSaved()
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Nova ideia"
      description="Registre uma ideia manualmente. Na Fase 2, o Laboratório também receberá ideias geradas por pesquisa real."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Salvar ideia
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <p className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-sm text-danger-ink">
            {error}
          </p>
        ) : null}
        <Field label="Título da ideia *" htmlFor={`${formId}-title`}>
          <Input
            id={`${formId}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex.: O erro que quase todo iniciante comete ao investir"
            autoFocus
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Canal relacionado" htmlFor={`${formId}-channel`} hint="opcional">
            <Select
              id={`${formId}-channel`}
              value={channelId}
              onChange={(event) => setChannelId(event.target.value)}
            >
              <option value="">Sem canal específico</option>
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor={`${formId}-status`}>
            <Select
              id={`${formId}-status`}
              value={status}
              onChange={(event) => setStatus(event.target.value as ContentIdea['status'])}
            >
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {ideaStatusMeta[value].label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Gancho (hook)" htmlFor={`${formId}-hook`} hint="opcional">
          <Textarea
            id={`${formId}-hook`}
            value={hook}
            onChange={(event) => setHook(event.target.value)}
            placeholder="Primeiros segundos que prendem a atenção do espectador."
            className="min-h-20"
          />
        </Field>
        <Field label="Ângulo da abordagem" htmlFor={`${formId}-angle`} hint="opcional">
          <Textarea
            id={`${formId}-angle`}
            value={angle}
            onChange={(event) => setAngle(event.target.value)}
            placeholder="Qual perspectiva torna esta ideia diferente do que já existe?"
            className="min-h-20"
          />
        </Field>
        <Field label="Justificativa / oportunidade" htmlFor={`${formId}-rationale`} hint="opcional">
          <Textarea
            id={`${formId}-rationale`}
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
            placeholder="Por que esta ideia tem potencial de crescimento, retenção ou monetização?"
            className="min-h-20"
          />
        </Field>
      </form>
    </Modal>
  )
}

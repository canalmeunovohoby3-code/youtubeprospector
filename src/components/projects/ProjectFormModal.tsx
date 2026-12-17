import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/useToast'
import { projectFormatMeta, projectStatusMeta } from '@/lib/labels'
import { emptyToNull, formatDateInput, getErrorMessage } from '@/lib/utils'
import { createProject, updateProject, type ProjectInput } from '@/services/supabase/projects'
import type { ChannelLite } from '@/services/supabase/channels'
import type { VideoProject } from '@/types/domain'

type ProjectFormModalProps = {
  project?: VideoProject | null
  channels: ChannelLite[]
  defaultPlannedDate?: string
  onClose: () => void
  onSaved: () => void
}

const formats = Object.keys(projectFormatMeta) as VideoProject['format'][]
const statuses = Object.keys(projectStatusMeta) as VideoProject['status'][]

function dateInputToIso(value: string): string | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day, 12, 0, 0).toISOString()
}

export function ProjectFormModal({
  project,
  channels,
  defaultPlannedDate,
  onClose,
  onSaved,
}: ProjectFormModalProps) {
  const formId = useId()
  const toast = useToast()
  const editing = Boolean(project)

  const [title, setTitle] = useState(project?.title ?? '')
  const [channelId, setChannelId] = useState(project?.channel_id ?? '')
  const [format, setFormat] = useState<VideoProject['format']>(project?.format ?? 'long_form')
  const [status, setStatus] = useState<VideoProject['status']>(project?.status ?? 'draft')
  const [contentType, setContentType] = useState(project?.content_type ?? '')
  const [niche, setNiche] = useState(project?.niche ?? '')
  const [targetKeyword, setTargetKeyword] = useState(project?.target_keyword ?? '')
  const [plannedDate, setPlannedDate] = useState(
    formatDateInput(project?.planned_publish_at) || defaultPlannedDate || '',
  )

  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('Informe o título de trabalho do projeto.')
      return
    }

    const input: ProjectInput = {
      title: cleanTitle,
      channel_id: emptyToNull(channelId),
      format,
      status,
      content_type: emptyToNull(contentType),
      niche: emptyToNull(niche),
      target_keyword: emptyToNull(targetKeyword),
      planned_publish_at: dateInputToIso(plannedDate),
    }

    setSaving(true)
    try {
      if (project) {
        await updateProject(project.id, input)
        toast({ tone: 'success', title: 'Projeto atualizado', description: cleanTitle })
      } else {
        await createProject(input)
        toast({ tone: 'success', title: 'Projeto criado', description: cleanTitle })
      }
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
      title={editing ? 'Editar projeto de vídeo' : 'Novo projeto de vídeo'}
      description="O projeto é o contêiner que reúne estratégia, roteiro, publicação, thumbnail, storyboard e planejamento."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {editing ? 'Salvar alterações' : 'Criar projeto'}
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

        <Field label="Título de trabalho *" htmlFor={`${formId}-title`}>
          <Input
            id={`${formId}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex.: Por que a maioria dos negócios digitais falha nos primeiros 90 dias"
            autoFocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Canal" htmlFor={`${formId}-channel`} hint="opcional">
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
          <Field label="Formato" htmlFor={`${formId}-format`}>
            <Select
              id={`${formId}-format`}
              value={format}
              onChange={(event) => setFormat(event.target.value as VideoProject['format'])}
            >
              {formats.map((value) => (
                <option key={value} value={value}>
                  {projectFormatMeta[value].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor={`${formId}-status`}>
            <Select
              id={`${formId}-status`}
              value={status}
              onChange={(event) => setStatus(event.target.value as VideoProject['status'])}
            >
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {projectStatusMeta[value].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo de conteúdo" htmlFor={`${formId}-content-type`} hint="opcional">
            <Input
              id={`${formId}-content-type`}
              value={contentType}
              onChange={(event) => setContentType(event.target.value)}
              placeholder="Ex.: documentário, tutorial, análise"
            />
          </Field>
          <Field label="Nicho" htmlFor={`${formId}-niche`} hint="opcional">
            <Input
              id={`${formId}-niche`}
              value={niche}
              onChange={(event) => setNiche(event.target.value)}
              placeholder="Ex.: tecnologia"
            />
          </Field>
          <Field label="Palavra-chave alvo" htmlFor={`${formId}-keyword`} hint="opcional">
            <Input
              id={`${formId}-keyword`}
              value={targetKeyword}
              onChange={(event) => setTargetKeyword(event.target.value)}
              placeholder="Ex.: como validar uma ideia"
            />
          </Field>
          <Field
            label="Publicação prevista"
            htmlFor={`${formId}-planned`}
            hint="opcional"
            className="sm:col-span-2"
          >
            <Input
              id={`${formId}-planned`}
              type="date"
              value={plannedDate}
              onChange={(event) => setPlannedDate(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

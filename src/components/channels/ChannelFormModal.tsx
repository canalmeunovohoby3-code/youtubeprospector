import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Checkbox, Field, Input, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage, emptyToNull, parseList } from '@/lib/utils'
import {
  createChannel,
  updateChannel,
  type ChannelInput,
} from '@/services/supabase/channels'
import type { ChannelWithSettings } from '@/types/domain'

type ChannelFormModalProps = {
  channel?: ChannelWithSettings | null
  onClose: () => void
  onSaved: () => void
}

export function ChannelFormModal({ channel, onClose, onSaved }: ChannelFormModalProps) {
  const formId = useId()
  const toast = useToast()
  const editing = Boolean(channel)

  const [title, setTitle] = useState(channel?.title ?? '')
  const [isOwned, setIsOwned] = useState(channel?.is_owned ?? false)
  const [niche, setNiche] = useState(channel?.niche ?? '')
  const [youtubeChannelId, setYoutubeChannelId] = useState(channel?.youtube_channel_id ?? '')
  const [handle, setHandle] = useState(channel?.handle ?? '')
  const [url, setUrl] = useState(channel?.url ?? '')
  const [description, setDescription] = useState(channel?.description ?? '')

  const settings = channel?.channel_settings
  const [language, setLanguage] = useState(settings?.language ?? 'pt-BR')
  const [targetAudience, setTargetAudience] = useState(settings?.target_audience ?? '')
  const [tone, setTone] = useState(settings?.tone ?? '')
  const [pillars, setPillars] = useState((settings?.content_pillars ?? []).join(', '))
  const [duration, setDuration] = useState(
    settings?.target_duration_minutes != null ? String(settings.target_duration_minutes) : '',
  )
  const [monetizationGoal, setMonetizationGoal] = useState(settings?.monetization_goal ?? '')
  const [notes, setNotes] = useState(settings?.notes ?? '')

  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('Informe o nome do canal.')
      return
    }

    const cleanUrl = emptyToNull(url)
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setError('A URL deve começar com http:// ou https://')
      return
    }

    let durationValue: number | null = null
    if (duration.trim()) {
      const parsed = Number(duration)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError('A duração alvo deve ser um número positivo (em minutos).')
        return
      }
      durationValue = Math.round(parsed)
    }

    const cleanHandle = emptyToNull(handle)
    const input: ChannelInput = {
      title: cleanTitle,
      is_owned: isOwned,
      niche: emptyToNull(niche),
      youtube_channel_id: emptyToNull(youtubeChannelId),
      handle: cleanHandle
        ? cleanHandle.startsWith('@')
          ? cleanHandle
          : `@${cleanHandle}`
        : null,
      url: cleanUrl,
      description: emptyToNull(description),
      settings: {
        language: language.trim() || 'pt-BR',
        target_audience: emptyToNull(targetAudience),
        tone: emptyToNull(tone),
        content_pillars: parseList(pillars),
        target_duration_minutes: durationValue,
        monetization_goal: emptyToNull(monetizationGoal),
        notes: emptyToNull(notes),
      },
    }

    setSaving(true)
    try {
      if (channel) {
        await updateChannel(channel.id, input)
        toast({ tone: 'success', title: 'Canal atualizado', description: cleanTitle })
      } else {
        await createChannel(input)
        toast({ tone: 'success', title: 'Canal cadastrado', description: cleanTitle })
      }
      onSaved()
    } catch (submitError) {
      const code = (submitError as { code?: string }).code
      if (code === '23505') {
        setError('Já existe um canal cadastrado com este ID do YouTube.')
      } else {
        setError(getErrorMessage(submitError))
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={editing ? 'Editar canal' : 'Novo canal'}
      description="Use para cadastrar canais concorrentes ou outros canais manualmente. Para o seu canal próprio, use &quot;Conectar meu canal do YouTube&quot; em Meus Canais. As configurações abaixo são opcionais e orientam os agentes de análise e produção."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {editing ? 'Salvar alterações' : 'Cadastrar canal'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-6" noValidate>
        {error ? (
          <p className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-sm text-danger-ink">
            {error}
          </p>
        ) : null}

        <div className="space-y-4">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-brand-400 uppercase">
            Identificação
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome do canal *" htmlFor={`${formId}-title`} className="sm:col-span-2">
              <Input
                id={`${formId}-title`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex.: Canal de referência do nicho"
                autoFocus
              />
            </Field>
            <Field label="Nicho principal" htmlFor={`${formId}-niche`}>
              <Input
                id={`${formId}-niche`}
                value={niche}
                onChange={(event) => setNiche(event.target.value)}
                placeholder="Ex.: finanças pessoais"
              />
            </Field>
            <Field label="ID do canal no YouTube" htmlFor={`${formId}-ytid`} hint="opcional">
              <Input
                id={`${formId}-ytid`}
                value={youtubeChannelId}
                onChange={(event) => setYoutubeChannelId(event.target.value)}
                placeholder="UCxxxxxxxxxxxxxxxxxxxxxx"
              />
            </Field>
            <Field label="@handle" htmlFor={`${formId}-handle`} hint="opcional">
              <Input
                id={`${formId}-handle`}
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
                placeholder="@canal"
              />
            </Field>
            <Field label="URL do canal" htmlFor={`${formId}-url`} hint="opcional" className="sm:col-span-2">
              <Input
                id={`${formId}-url`}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://www.youtube.com/@canal"
              />
            </Field>
            <Field label="Descrição" htmlFor={`${formId}-description`} hint="opcional" className="sm:col-span-2">
              <Textarea
                id={`${formId}-description`}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Resumo da proposta e posicionamento do canal."
                className="min-h-20"
              />
            </Field>
          </div>
        </div>

        <div className="space-y-4 border-t border-line/70 pt-5">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-brand-400 uppercase">
            Estratégia do canal
          </p>
          <Checkbox
            checked={isOwned}
            onChange={(event) => setIsOwned(event.target.checked)}
            label="Este é um canal meu"
            description="Canais próprios habilitam futuramente a análise com dados privados do YouTube Analytics."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Público-alvo" htmlFor={`${formId}-audience`} hint="opcional">
              <Input
                id={`${formId}-audience`}
                value={targetAudience}
                onChange={(event) => setTargetAudience(event.target.value)}
                placeholder="Ex.: profissionais de 25 a 40 anos"
              />
            </Field>
            <Field label="Tom de voz" htmlFor={`${formId}-tone`} hint="opcional">
              <Input
                id={`${formId}-tone`}
                value={tone}
                onChange={(event) => setTone(event.target.value)}
                placeholder="Ex.: direto, analítico, didático"
              />
            </Field>
            <Field label="Idioma dos conteúdos" htmlFor={`${formId}-language`}>
              <Input
                id={`${formId}-language`}
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                placeholder="pt-BR"
              />
            </Field>
            <Field label="Duração alvo (min)" htmlFor={`${formId}-duration`} hint="opcional">
              <Input
                id={`${formId}-duration`}
                type="number"
                min={1}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder="Ex.: 12"
              />
            </Field>
            <Field
              label="Pilares de conteúdo"
              htmlFor={`${formId}-pillars`}
              hint="separe por vírgulas"
              className="sm:col-span-2"
            >
              <Input
                id={`${formId}-pillars`}
                value={pillars}
                onChange={(event) => setPillars(event.target.value)}
                placeholder="Ex.: tutoriais, análises de mercado, bastidores"
              />
            </Field>
            <Field
              label="Objetivo de monetização"
              htmlFor={`${formId}-monetization`}
              hint="opcional"
              className="sm:col-span-2"
            >
              <Input
                id={`${formId}-monetization`}
                value={monetizationGoal}
                onChange={(event) => setMonetizationGoal(event.target.value)}
                placeholder="Ex.: AdSense + afiliados + produto próprio"
              />
            </Field>
            <Field
              label="Identidade editorial declarada / observações"
              htmlFor={`${formId}-notes`}
              hint="opcional · usado pela inteligência central para respeitar a proposta do canal"
              className="sm:col-span-2"
            >
              <Textarea
                id={`${formId}-notes`}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ex.: proposta/conceito do canal, universo editorial, personagem, estilo visual, temas que pretende explorar e limites do que não combina com o canal."
                className="min-h-20"
              />
            </Field>
          </div>
        </div>
      </form>
    </Modal>
  )
}

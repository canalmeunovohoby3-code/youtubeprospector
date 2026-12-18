import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.Deno = { env: { get: () => undefined } }
const M = await import('../supabase/functions/_shared/youtubeMetrics.ts')

const NOW = new Date('2026-12-18T12:00:00Z')

function uploadsFor(channelBaseline, extra = []) {
  const videos = []
  for (let index = 0; index < channelBaseline.length; index += 1) {
    videos.push({
      video_id: `base-${index}`,
      title: `Base ${index}`,
      view_count: channelBaseline[index],
      published_at: `2026-0${index < 9 ? index + 1 : 1}-10T12:00:00Z`,
      duration_seconds: 600,
    })
  }
  return [...videos, ...extra]
}

test('mediana, VSR, views/dia e divisão por zero', () => {
  assert.equal(M.median([1, 2, 3, 4]), 2.5)
  assert.equal(M.median([]), null)
  assert.equal(M.computeVsr(1000, 100), 10)
  assert.equal(M.computeVsr(1000, 0), null)
  assert.equal(M.computeVsr(1000, null), null)
  assert.equal(M.computeViewsPerDay(1000, 10), 100)
  assert.equal(M.computeViewsPerDay(1000, 0), null)
  assert.equal(M.computeViewsPerHourLifetime(1000, 10), 100)
})

test('baseline rolling: usa somente anteriores do mesmo formato, exclui o próprio vídeo e exige mínimo 3', () => {
  const target = {
    video_id: 'target',
    view_count: 30000,
    published_at: '2026-12-01T12:00:00Z',
    duration_seconds: 600,
  }
  const uploads = uploadsFor([1000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 500000], [
    { ...target },
    { video_id: 'short-future', view_count: 900000, published_at: '2026-12-02T12:00:00Z', duration_seconds: 60 },
    { video_id: 'future', view_count: 900000, published_at: '2026-12-10T12:00:00Z', duration_seconds: 600 },
    { video_id: 'short-old', view_count: 900000, published_at: '2026-01-01T12:00:00Z', duration_seconds: 45 },
  ])
  const baseline = M.computeRollingBaseline(target, uploads, 10)
  assert.equal(baseline.baseline_type, 'rolling')
  assert.equal(baseline.baseline_median_views, 2000)
  assert.equal(baseline.multiplier, 15)
  assert.equal(baseline.baseline_sample_size, 10)
  assert.equal(baseline.baseline_confidence, 'alta')
  assert.ok(!baseline.previous_video_ids.includes('target'))
  assert.ok(!baseline.previous_video_ids.includes('short-old'))
  const onlyTwo = M.computeRollingBaseline(target, uploadsFor([1000, 2000]))
  assert.equal(onlyTwo.baseline_type, 'none')
  assert.equal(onlyTwo.baseline_confidence, 'insuficiente')
})

test('baseline por período usa janela ±15 dias, vídeos maduros e não mistura Shorts', () => {
  const target = {
    video_id: 'target',
    view_count: 20000,
    published_at: '2026-11-20T12:00:00Z',
    duration_seconds: 600,
  }
  const uploads = uploadsFor(
    [],
    [
      ...Array.from({ length: 4 }, (_, i) => ({
        video_id: `peer-${i}`,
        view_count: 1000,
        published_at: `2026-11-${String(10 + i)}T12:00:00Z`,
        duration_seconds: 600,
      })),
      { video_id: 'peer-short', view_count: 999999, published_at: '2026-11-12T12:00:00Z', duration_seconds: 60 },
      { video_id: 'peer-fresh', view_count: 999999, published_at: '2026-12-15T12:00:00Z', duration_seconds: 600 },
      { ...target },
    ],
  )
  const period = M.computePeriodBaseline(target, uploads, NOW)
  assert.equal(period.baseline_type, 'period')
  assert.equal(period.baseline_scope, 'window')
  assert.equal(period.baseline_median_views, 1000)
  assert.equal(period.multiplier, 20)
  assert.ok(!period.previous_video_ids.includes('peer-short'))
  assert.ok(!period.previous_video_ids.includes('peer-fresh'))
})

test('maturidade, projeção 30d, ajuste por idade e faixas de outlier', () => {
  assert.equal(M.maturityIndex(0), 0.2)
  assert.equal(M.maturityIndex(7), 0.68)
  assert.equal(M.maturityIndex(30), 1)
  assert.equal(M.maturityIndex(60), 1)
  assert.equal(M.projected30dViews(6800, 7), 10000)
  const adjusted = M.ageAdjustedOutlier(6800, 1000, 7)
  assert.ok(adjusted > 9.9 && adjusted < 10.1)
  assert.equal(M.outlierBand(1.2), 'normal')
  assert.equal(M.outlierBand(1.5), 'acima_da_media')
  assert.equal(M.outlierBand(2), 'notavel')
  assert.equal(M.outlierBand(3), 'forte_outlier')
  assert.equal(M.outlierBand(5), 'viral')
  assert.equal(M.outlierBand(10), 'mega_outlier')
  assert.equal(M.outlierBand(null), 'sem_baseline')
})

test('vídeo de canal pequeno é outlier confirmado; sem baseline confiável vira promissório/insuficiente', () => {
  const uploads = uploadsFor([2000, 2000, 2000, 2000, 2000], [
    { video_id: 'viral', view_count: 150000, published_at: '2026-12-10T12:00:00Z', duration_seconds: 600 },
  ])
  const metrics = M.computeOpportunityMetrics({
    video_id: 'viral',
    title: 'Viral',
    view_count: 150000,
    subscriber_count: 5000,
    published_at: '2026-12-10T12:00:00Z',
    duration_seconds: 600,
    channel_uploads: uploads,
    now: NOW,
    minViews: 5000,
  })
  assert.equal(metrics.vsr, 30)
  assert.equal(metrics.outlier_status, 'outlier_confirmado')
  assert.equal(metrics.outlier_band, 'mega_outlier')
  assert.equal(metrics.baseline_confidence, 'alta')

  const promising = M.computeOpportunityMetrics({
    video_id: 'new',
    title: 'Novo',
    view_count: 20000,
    subscriber_count: 2000,
    published_at: '2026-12-15T12:00:00Z',
    duration_seconds: 600,
    channel_uploads: [
      { video_id: 'new', view_count: 20000, published_at: '2026-12-15T12:00:00Z', duration_seconds: 600 },
      { video_id: 'only-one', view_count: 500, published_at: '2026-12-01T12:00:00Z', duration_seconds: 600 },
    ],
    now: NOW,
    minViews: 5000,
  })
  assert.equal(promising.outlier_status, 'oportunidade_promissoria')
  assert.equal(promising.baseline_confidence, 'insuficiente')

  const low = M.computeOpportunityMetrics({
    video_id: 'low',
    view_count: 6,
    subscriber_count: 5000,
    published_at: '2026-12-17T12:00:00Z',
    duration_seconds: 600,
    channel_uploads: [],
    now: NOW,
    minViews: 5000,
  })
  assert.equal(low.outlier_status, 'dados_insuficientes')
})

test('velocidade por snapshots: VPH 24h/48h, aceleração e histórico insuficiente', () => {
  const empty = M.computeVelocityMetrics([], NOW, 1000, 10)
  assert.equal(empty.vph_24h, null)
  assert.equal(empty.has_enough_history, false)
  const snapshots = [
    { captured_at: '2026-12-16T12:00:00Z', views: 10000 },
    { captured_at: '2026-12-17T12:00:00Z', views: 20000 },
    { captured_at: '2026-12-18T12:00:00Z', views: 40000 },
  ]
  const velocity = M.computeVelocityMetrics(snapshots, NOW, 40000, 120)
  assert.equal(velocity.vph_24h, 833.33)
  assert.equal(velocity.views_gained_24h, 20000)
  assert.equal(velocity.vph_48h, 625)
  assert.ok(velocity.acceleration !== null && velocity.acceleration > 1.5)
  const one = M.computeVelocityMetrics([{ captured_at: '2026-12-18T12:00:00Z', views: 5000 }], NOW, 5000, 24)
  assert.equal(one.vph_24h, null)
  assert.equal(one.acceleration, null)
})

test('score de oportunidade: relevância é requisito de entrada; métricas ausentes não viram zero', () => {
  const baseMetrics = M.computeOpportunityMetrics({
    video_id: 'v1',
    view_count: 100000,
    subscriber_count: 5000,
    published_at: '2026-12-10T12:00:00Z',
    duration_seconds: 600,
    channel_uploads: uploadsFor([2000, 2000, 2000, 2000, 2000], [
      { video_id: 'v1', view_count: 100000, published_at: '2026-12-10T12:00:00Z', duration_seconds: 600 },
    ]),
    now: NOW,
  })
  const high = M.computeOpportunityScore({ editorial_relevance: 'alta', metrics: baseMetrics })
  const medium = M.computeOpportunityScore({ editorial_relevance: 'media', metrics: baseMetrics })
  const none = M.computeOpportunityScore({ editorial_relevance: 'irrelevante', metrics: baseMetrics })
  assert.ok(high.opportunity_score > medium.opportunity_score)
  assert.equal(none.opportunity_score, 0)
  assert.ok(high.performance_score > 0)
  assert.ok(!('velocity' in high.weights_used))
})

test('tendências: n-grams, frequência, diversidade de canais, lift e emergente só com evidência temporal', () => {
  const videos = [
    { video_id: '1', title: 'Como economizar dinheiro no mercado', channel_id: 'c1', published_at: '2026-12-01T00:00:00Z', outlier: true, outlier_multiplier: 4 },
    { video_id: '2', title: 'Como economizar dinheiro na prática', channel_id: 'c2', published_at: '2026-12-05T00:00:00Z', outlier: true, outlier_multiplier: 3 },
    { video_id: '3', title: 'Dicas de mercado para iniciantes', channel_id: 'c2', published_at: '2026-08-01T00:00:00Z', outlier: false, outlier_multiplier: 1 },
    { video_id: '4', title: 'Receita simples de bolo', channel_id: 'c1', published_at: '2025-12-01T00:00:00Z', outlier: false, outlier_multiplier: 1 },
  ]
  const result = M.computeKeywordTrends(videos, { windowDays: 90, now: NOW, minOccurrences: 2 })
  const phrase = result.trends.find((trend) => trend.phrase === 'economizar dinheiro')
  assert.ok(phrase)
  assert.equal(phrase.occurrences, 2)
  assert.equal(phrase.channel_diversity, 2)
  assert.ok(phrase.outlier_lift !== null && phrase.outlier_lift > 1)
  assert.ok(['emergente', 'validada', 'promissora'].includes(phrase.status))
  const isolated = M.computeKeywordTrends(
    [
      { video_id: 'a', title: 'termo isolado aqui', channel_id: 'c1', published_at: '2026-12-01T00:00:00Z', outlier: true },
      { video_id: 'b', title: 'termo isolado ali', channel_id: 'c1', published_at: '2026-12-02T00:00:00Z', outlier: false },
    ],
    { now: NOW },
  ).trends.find((trend) => trend.phrase === 'termo isolado')
  assert.equal(isolated.status, 'sinal_isolado')
  const withoutTemporal = M.computeKeywordTrends(
    [
      { video_id: 'x', title: 'assunto novo aparece', channel_id: 'c1', published_at: '2026-12-01T00:00:00Z', outlier: true },
      { video_id: 'y', title: 'assunto novo aparece', channel_id: 'c2', published_at: '2026-12-02T00:00:00Z', outlier: true },
    ],
    { now: NOW },
  )
  assert.equal(withoutTemporal.temporal_evidence_available, false)
  assert.ok(withoutTemporal.trends.every((trend) => trend.status !== 'emergente'))
})

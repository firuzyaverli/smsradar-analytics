import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../../mock/config'
import { getDemoDataset } from '../../mock/generator'
import { formatNumber } from '../../utils/format'
import { buildCardCharts, cardChartsNote, CARD_CHARTS, CARD_CHART_KEYS, chartIdOfCard, HIDDEN_CARD_CHARTS, windowStart } from './cardCharts'
import { buildStatCards } from './cards'

const ds = getDemoDataset(DEMO_CONFIG)
const TO = DEMO_CONFIG.to
const rowsOf = (from, to) => ds.dailyMetrics.filter((m) => m.date >= from && m.date <= to && CARD_CHART_KEYS.includes(m.metricKey))
const { months, charts } = buildCardCharts(rowsOf(windowStart(TO), TO), 'demo', TO)
const byId = (id) => charts.find((c) => c.id === id)
const valueOf = (key, date) => ds.dailyMetrics.find((m) => m.metricKey === key && m.date === date)?.value

describe('Ümumi panel charts = the cards month by month', () => {
  it('one chart per card (except the hidden ones; Aktivləşən + Deaktiv olan share one), in the cards\' order, over the last 12 months', () => {
    const cards = buildStatCards(rowsOf(DEMO_CONFIG.from, TO), 'demo', { from: DEMO_CONFIG.from, to: TO })
    expect(HIDDEN_CARD_CHARTS).toEqual(['premium_exam'])
    const visible = cards.map((c) => c.id).filter((id) => !HIDDEN_CARD_CHARTS.includes(id))
    expect(CARD_CHARTS.map((c) => c.id)).toEqual([...new Set(visible.map(chartIdOfCard))])
    expect(chartIdOfCard('activated')).toBe('subscription_flow')
    expect(chartIdOfCard('deactivated')).toBe('subscription_flow')
    expect(months).toHaveLength(12)
    expect(months.at(-1)).toBe(TO.slice(0, 7))
    for (const c of charts) expect(c.availability, c.id).toBe('SUCCESS')
  })

  it('the last month = the card (snapshot on the range\'s last day, flows summed over the year)', () => {
    const cards = buildStatCards(rowsOf(`${months[0]}-01`, TO), 'demo', { from: `${months[0]}-01`, to: TO })
    for (const card of cards.filter((c) => !HIDDEN_CARD_CHARTS.includes(c.id))) {
      const chart = byId(chartIdOfCard(card.id))
      const last = months.length - 1
      const rows = chart.data.tooltip(last)
      if (card.kind === 'SNAPSHOT') {
        // Headline (total / single value) and its parts, as on the card.
        // The card's big number is its last value (Ümumi …; a one-value card: that value).
        expect(rows[0].value, card.id).toBe(formatNumber(card.values.at(-1).value))
        for (const part of card.values.slice(0, -1)) {
          expect(rows.find((r) => r.name === part.label)?.value, `${card.id}: ${part.label}`).toBe(formatNumber(part.value))
        }
      } else {
        const sum = (id) => chart.data.series.find((s) => s.id === id).data.reduce((n, v) => n + v, 0)
        if (card.id === 'auto_report') {
          expect(sum('auto_report_successful')).toBe(card.values[0].value)
          expect(sum('auto_report_failed')).toBe(card.values[1].value)
          const totals = months.map((_m, i) => chart.data.tooltip(i)[0].value)
          expect(totals.at(-1)).toBe(formatNumber(chart.data.series.reduce((n, s) => n + s.data[last], 0)))
        } else {
          // the card's own series (a shared chart: the one named like the card)
          const own = chart.data.series.find((s) => s.name === card.title) ?? chart.data.series[0]
          expect(sum(own.id), card.id).toBe(card.values[0].value)
        }
      }
    }
  })

  it('Aktivləşən + Deaktiv olan: one chart, a column each (side by side, not stacked), each its own month sum', () => {
    const flow = byId('subscription_flow').data
    expect(flow.groups.map((g) => g.id)).toEqual(['activated_subscriptions', 'deactivated_subscriptions'])
    expect(flow.tooltip(5).map((r) => r.name)).toEqual(['Aktivləşən abunəliklər', 'Deaktiv olan abunəliklər'])
    expect(flow.table.columns).toEqual(['Ay', 'Aktivləşən abunəliklər', 'Deaktiv olan abunəliklər'])
    const june = (key) => ds.dailyMetrics.filter((m) => m.metricKey === key && m.date.startsWith('2026-06')).reduce((n, m) => n + m.value, 0)
    expect(flow.series.map((s) => s.data[5])).toEqual([june('activated_subscriptions'), june('deactivated_subscriptions')])
  })

  it('a snapshot column = the month\'s last day; the tooltip names the month, the last one is not over', () => {
    const premium = byId('premium').data
    expect(premium.series.map((s) => s.name)).toEqual(['Aktiv abunəliklər', 'Balans yoxdur', 'Deaktiv abunəliklər'])
    expect(premium.titles[5]).toBe('İyun 2026')
    const rows = premium.tooltip(5)
    expect(rows.map((r) => r.name)).toEqual(['Ümumi abunəliklər', 'Aktiv abunəliklər', 'Balans yoxdur', 'Deaktiv abunəliklər'])
    expect(rows[1].value).toBe(formatNumber(valueOf('premium_active', '2026-06-30')))
    expect(rows[0].value).toBe(formatNumber(valueOf('premium_total', '2026-06-30')))
    expect(premium.table.rows).toHaveLength(12)
    expect(byId('premium').period).toBe('Hər ayın sonuna: aktiv, balans yoxdur və deaktiv abunəliklər · Yanvar 2026 – Dekabr 2026')
    expect(byId('new_users').period).toMatch(/^Hər ay: yeni istifadəçilər · /)
  })

  it('Ümumi istifadəçilər: Aktiv / Deaktiv stacked, Ümumi = their sum each month-end', () => {
    const users = byId('users_total')
    expect(users.data.series.map((s) => s.name)).toEqual(['Aktiv istifadəçilər', 'Silinmiş istifadəçilər'])
    expect(users.period).toBe('Hər ayın sonuna: aktiv və silinmiş istifadəçilər · Yanvar 2026 – Dekabr 2026')
    const rows = users.data.tooltip(5)
    expect(rows.map((r) => r.name)).toEqual(['Ümumi istifadəçilər', 'Aktiv istifadəçilər', 'Silinmiş istifadəçilər'])
    expect(rows[0].value).toBe(formatNumber(valueOf('users_total', '2026-06-30')))
    expect(rows[1].value).toBe(formatNumber(valueOf('users_active', '2026-06-30')))
    expect(rows[2].value).toBe(formatNumber(valueOf('users_inactive', '2026-06-30')))
    months.forEach((_m, i) => expect(users.data.series[0].data[i] + users.data.series[1].data[i]).toBe(Number(users.data.tooltip(i)[0].value.replace(/\s/g, ''))))
  })

  it('Avto hesabat: Uğurlu / Uğursuz stacked, Cəmi cəhd = the attempts metric; each status split 3 / 6 AZN', () => {
    const c = byId('auto_report').data
    expect(c.series.map((s) => s.name)).toEqual(['Uğurlu', 'Uğursuz'])
    const rows = c.tooltip(3)
    expect(rows.map((r) => [r.name, r.indent ?? 0])).toEqual([
      ['Cəmi cəhd', 0],
      ['Uğurlu', 1],
      ['3 AZN', 2],
      ['6 AZN', 2],
      ['Uğursuz', 1],
      ['3 AZN', 2],
      ['6 AZN', 2],
    ])
    expect(rows[0].value).toBe(formatNumber(c.series[0].data[3] + c.series[1].data[3]))
    // 3 AZN + 6 AZN = the status, every month; the packages are in the table too.
    for (const s of c.series) {
      expect(s.parts.map((p) => p.name)).toEqual(['3 AZN', '6 AZN'])
      months.forEach((_m, i) => expect(s.parts[0].data[i] + s.parts[1].data[i], `${s.id} ${i}`).toBe(s.data[i]))
      expect(s.parts.every((p) => p.data.some((v) => v > 0))).toBe(true)
    }
    expect(c.table.columns).toEqual(['Ay', 'Cəmi cəhd', 'Cəmi cəhd: Uğurlu', 'Uğurlu: 3 AZN', 'Uğurlu: 6 AZN', 'Cəmi cəhd: Uğursuz', 'Uğursuz: 3 AZN', 'Uğursuz: 6 AZN'])
  })

  it('missing days: the month shows no value (no fallback) and the chart is PARTIAL; Excel drops DEMO-only parts', () => {
    const cut = rowsOf(windowStart(TO), TO).filter((r) => r.date !== TO)
    const r = buildCardCharts(cut, 'demo', TO)
    const lottery = r.charts.find((c) => c.id === 'lottery')
    expect(lottery.availability).toBe('PARTIAL')
    expect(lottery.data.tooltip(11)[0].value).toBe('—')
    const imported = buildCardCharts([{ date: '2026-11-05', metricKey: 'premium_active', value: 40 }, { date: '2026-11-05', metricKey: 'premium_total', value: 55 }], 'imported', '2026-11-05')
    const premium = imported.charts.find((c) => c.id === 'premium')
    expect(premium.data.series.map((s) => s.name)).toEqual(['Aktiv abunəliklər'])
    expect(premium.data.tooltip(0).map((x) => x.value)).toEqual(['55', '40'])
    expect(imported.charts.find((c) => c.id === 'new_users').availability).toBe('UNAVAILABLE')
  })
})

describe('Ümumi panel chart colors', () => {
  it('every chart has its own color (no two charts share a series color)', () => {
    const firsts = charts.map((c) => c.data.series[0].color)
    expect(new Set(firsts).size).toBe(charts.length)
    const all = charts.flatMap((c) => c.data.series.map((s) => s.color))
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('the note above the charts (BUG-08, 17.12.2026)', () => {
  it('says the charts ignore the start date, and names a month that is not whole', () => {
    expect(cardChartsNote('2026-12-17', '2026-12-17')).toContain('Dekabr 2026: ay davam edir, sütun 17.12.2026 tarixinədəkdir.')
    expect(cardChartsNote('2026-11-10', '2026-12-17')).toContain('Noyabr 2026: ay tam deyil')
    const whole = cardChartsNote('2026-11-30', '2026-12-17')
    expect(whole).toContain('tarix filtrinin başlanğıcından asılı deyil')
    expect(whole).not.toMatch(/davam edir|tam deyil/)
  })
})

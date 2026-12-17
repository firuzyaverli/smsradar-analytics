import { describe, expect, it } from 'vitest'
import { findMetricByExcelLabel, getMetric, isMetricAvailable, METRICS, normalizeMetricLabel } from './metrics'

describe('metric registry', () => {
  it('has the 47 approved metrics with unique keys and complete definitions', () => {
    expect(METRICS).toHaveLength(47) // + lottery_users_total (14.12.2026)
    expect(new Set(METRICS.map((m) => m.key)).size).toBe(47)
    for (const m of METRICS) {
      expect(m.label).not.toBe('')
      expect(['SNAPSHOT', 'FLOW', 'UNIQUE_FLOW']).toContain(m.type)
      expect(m.availableIn).toContain('demo')
    }
  })

  it('classifies types as in the data dictionary', () => {
    expect(getMetric('vehicles_active')?.type).toBe('SNAPSHOT')
    expect(getMetric('premium_exam_active_users')?.type).toBe('SNAPSHOT')
    expect(getMetric('new_users')?.type).toBe('FLOW')
    expect(getMetric('unique_vehicles_added')?.type).toBe('UNIQUE_FLOW')
    expect(getMetric('unique_charged_subscriptions')?.unit).toBe('SUBSCRIPTION')
    // Avto hesabat: sold reports up to the day (cumulative) and the day's payment attempts
    expect(getMetric('auto_report_total')).toMatchObject({ type: 'SNAPSHOT', unit: 'REPORT', label: 'Avto hesabat — cəmi (3 + 6 AZN)' })
    expect(getMetric('auto_report_attempts')).toMatchObject({ type: 'FLOW', unit: 'TRANSACTION' })
  })

  it('IMPORTED: inactive snapshots and flows are unavailable (never derived from total − active)', () => {
    for (const key of ['vehicles_inactive', 'premium_inactive', 'exam_inactive', 'licenses_inactive', 'vehicles_no_balance', 'premium_no_balance', 'exam_no_balance', 'licenses_no_balance', 'new_users', 'charge_attempts']) {
      expect(isMetricAvailable(key, 'imported')).toBe(false)
    }
    expect(METRICS.filter((m) => m.availableIn.includes('imported')).map((m) => m.key)).toEqual([
      'vehicles_active',
      'vehicles_total',
      'premium_active',
      'premium_total',
      'exam_active',
      'exam_total',
      'licenses_active',
      'licenses_total',
      'card_customers_total',
      'auto_report_total',
      'lottery_chances_total',
      'premium_exam_active_users',
    ])
  })
})

describe('Excel label mapping (screenshot labels, two-level header)', () => {
  it.each([
    ['Avtomobillərin sayı', 'active', 'vehicles_active'],
    ['Avtomobillərin sayı', 'total', 'vehicles_total'],
    ['Premium userlərin sayı', 'active', 'premium_active'],
    ['İmtahan sayı', 'total', 'exam_total'],
    ['Sürücülük vəsiqəsinin sayı', 'active', 'licenses_active'],
    ['Kart müştərilərinin sayı', 'total', 'card_customers_total'],
    ['Avto hesabat sayı', 'total', 'auto_report_total'],
    ['Shans sayi', 'total', 'lottery_chances_total'],
    ['Şans sayı', 'total', 'lottery_chances_total'],
    ['Premium +Imtahan aktiv', 'total', 'premium_exam_active_users'],
  ])('%s / %s → %s', (label, column, key) => {
    expect(findMetricByExcelLabel(label, column)?.key).toBe(key)
  })

  it('normalizes whitespace, case, "+" spacing and Azerbaijani i/İ/ı/I', () => {
    expect(normalizeMetricLabel('  İMTAHAN   sayı ')).toBe(normalizeMetricLabel('imtahan sayi'))
    expect(normalizeMetricLabel('Premium+İmtahan aktiv')).toBe(normalizeMetricLabel('Premium + Imtahan aktiv'))
    expect(findMetricByExcelLabel('  avtomobillərin   SAYI ', 'total')?.key).toBe('vehicles_total')
  })

  it('empty "Aktiv" cells of total-only metrics are not applicable, not missing data', () => {
    for (const label of ['Kart müştərilərinin sayı', 'Avto hesabat sayı', 'Shans sayi', 'Premium +Imtahan aktiv']) {
      expect(findMetricByExcelLabel(label, 'active')).toBeUndefined()
    }
  })

  it('unknown labels do not match (no fuzzy matching)', () => {
    expect(findMetricByExcelLabel('Avtomobil sayı', 'total')).toBeUndefined()
  })
})

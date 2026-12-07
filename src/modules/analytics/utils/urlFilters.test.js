import { describe, expect, it } from 'vitest'
import { pageIdFromPath, parseFilters, serializeFilters, withFilterPatch } from './urlFilters'

const parse = (page, query) => parseFilters(page, new URLSearchParams(query))

describe('URL query validation', () => {
  it('accepts valid parameters for the page', () => {
    const { filters, dropped } = parse(
      'subscriptions',
      'dataset=imported&from=2026-11-01&to=2026-11-07&service=PREMIUM&accident=AZN_6&page=2&pageSize=50&sortOrder=asc',
    )
    expect(dropped).toEqual([])
    expect(filters).toEqual({
      dataset: 'imported',
      from: '2026-11-01',
      to: '2026-11-07',
      service: 'PREMIUM',
      accident: 'AZN_6',
      page: 2,
      pageSize: 50,
      sortOrder: 'asc',
    })
  })

  it('drops invalid values and falls back to defaults', () => {
    const { filters, dropped } = parse('charges', 'dataset=prod&status=OK&page=0&pageSize=33&method=CASH&userId=<script>')
    expect(filters).toEqual({ dataset: 'demo' })
    expect(dropped.sort()).toEqual(['dataset', 'method', 'page', 'pageSize', 'status', 'userId'])
  })

  it('rejects impossible or reversed date ranges as a pair', () => {
    expect(parse('dashboard', 'from=2026-11-31&to=2026-12-01').filters).toEqual({ dataset: 'demo', to: '2026-12-01' }) // only the invalid bound is dropped
    expect(parse('dashboard', 'from=2026-11-10&to=2026-11-01').filters).toEqual({ dataset: 'demo' })
    // one bound alone is valid (open range)
    expect(parse('dashboard', 'from=2026-11-10').filters).toEqual({ dataset: 'demo', from: '2026-11-10' })
    expect(parse('dashboard', 'to=2026-11-10').filters).toEqual({ dataset: 'demo', to: '2026-11-10' })
  })

  it('drops parameters not allowed on the page', () => {
    const { filters, dropped } = parse('dashboard', 'service=PREMIUM&transactionId=CHG-1')
    expect(filters).toEqual({ dataset: 'demo' })
    expect(dropped).toEqual(['service', 'transactionId'])
  })

  it('never accepts free-text search, phone or permission overrides from the URL', () => {
    const { filters, dropped } = parse('users', 'q=0501234567&phone=0501234567&perm=admin&permissions=all&role=admin&skipAuth=true')
    expect(filters).toEqual({ dataset: 'demo' })
    expect(dropped.sort()).toEqual(['perm', 'permissions', 'phone', 'q', 'role', 'skipAuth'])
  })

  it('serializes canonically and omits defaults', () => {
    expect(serializeFilters({ dataset: 'demo', page: 1, pageSize: 20, from: '2026-11-01', to: '2026-11-02' }).toString()).toBe(
      'from=2026-11-01&to=2026-11-02',
    )
    expect(serializeFilters({ dataset: 'imported', status: 'FAILED', page: 3 }).toString()).toBe('dataset=imported&status=FAILED&page=3')
  })

  it('a filter change resets page to 1; a page change keeps the filters', () => {
    const current = { dataset: 'demo', status: 'ACTIVE', page: 4 }
    expect(withFilterPatch(current, { status: 'INACTIVE' })).toEqual({ dataset: 'demo', status: 'INACTIVE' })
    expect(withFilterPatch(current, { page: 5 })).toEqual({ dataset: 'demo', status: 'ACTIVE', page: 5 })
    expect(withFilterPatch(current, { status: undefined })).toEqual({ dataset: 'demo' })
  })

  it('maps paths to page ids', () => {
    expect(pageIdFromPath('/analytics/charges')).toBe('charges')
    expect(pageIdFromPath('/analytics/finance')).toBeNull()
  })
})

describe('İstifadəçilər URL filters', () => {
  it('accepts İmtahan / Premium / Status / Qeydiyyat tarixi and drops invalid or removed params', () => {
    const ok = parse('users', 'exam=NO_BALANCE&premium=OPEN&accident=AZN_6&status=DELETED&regFrom=2026-11-01&regTo=2026-11-30&sortBy=userId')
    expect(ok.dropped).toEqual([])
    expect(ok.filters).toMatchObject({ exam: 'NO_BALANCE', premium: 'OPEN', accident: 'AZN_6', status: 'DELETED', regFrom: '2026-11-01', regTo: '2026-11-30' })
    expect(serializeFilters(ok.filters).toString()).toBe(
      'status=DELETED&exam=NO_BALANCE&premium=OPEN&accident=AZN_6&regFrom=2026-11-01&regTo=2026-11-30&sortBy=userId',
    )
    const bad = parse('users', 'exam=ACTIVE_PENDING&accident=AZN_9&status=CANCELLED&regTo=2026-13-01&lastLoginFrom=2026-11-01&platform=IOS&sortBy=appVersion')
    expect(bad.dropped.sort()).toEqual(['accident', 'exam', 'lastLoginFrom', 'platform', 'regTo', 'sortBy', 'status'])
    // Not allowed on other pages.
    expect(parse('vehicles', 'exam=ACTIVE').dropped).toEqual(['exam'])
  })
})

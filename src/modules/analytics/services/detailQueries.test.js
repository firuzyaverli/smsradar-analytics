import { describe, expect, it } from 'vitest'
import {
  idContains,
  inEventGroup,
  looksLikeFullPhone,
  matchesEventFilters,
  matchesFullPhone,
  matchesId,
  matchesMaskedPhone,
  matchesPlate,
  sortRows,
} from './detailQueries'

const PHONE = '+994 50 *** ** 12'

describe('masked phone search (visible digits only, spec §9)', () => {
  it.each([
    ['50', true],
    ['5', true],
    ['12', true],
    ['2', true],
    ['050', true],
    ['+994 50', true],
    ['99450', true],
    ['50 *** ** 12', true],
    ['*12', true],
    ['', true],
    ['   ', true],
  ])('%j matches', (q, expected) => {
    expect(matchesMaskedPhone(PHONE, q)).toBe(expected)
  })

  it.each([
    ['51', 'other prefix'],
    ['13', 'other last digits'],
    ['45', 'no match across the country code / prefix boundary'],
    ['0501234512', 'a full number never matches — hidden digits are not guessed'],
    ['+994501234512', 'full number in international format'],
    ['-', 'separators only'],
    ['abc', 'letters'],
  ])('%j does not match (%s)', (q) => {
    expect(matchesMaskedPhone(PHONE, q)).toBe(false)
  })

  it('detects full-number input so the UI can explain the limitation', () => {
    expect(looksLikeFullPhone('050 123 45 12')).toBe(true)
    expect(looksLikeFullPhone('050')).toBe(false)
    expect(looksLikeFullPhone('+994 50 *** ** 12')).toBe(false)
  })
})

describe('full phone search (every page and drawer, user 12.12.2026)', () => {
  it.each(['0773268436', '994773268436', '773268436', '+994 77 326 84 36', '077 326-84-36', '8436', '077'])('%j finds 994773268436', (q) => {
    expect(matchesFullPhone('994773268436', q)).toBe(true)
    expect(matchesMaskedPhone('994773268436', q)).toBe(true)
  })
  it.each(['0503268436', '99-BA-958', 'abc', '-'])('%j does not match', (q) => {
    expect(matchesFullPhone('994773268436', q)).toBe(false)
  })
})

describe('DQN and ID matching', () => {
  it('DQN ignores case, spaces and dashes; unique by Vehicle ID is a separate concern', () => {
    expect(matchesPlate('77-RB-234', '77rb')).toBe(true)
    expect(matchesPlate('77-RB-234', 'rb 234')).toBe(true)
    expect(matchesPlate('77-RB-234', '77-RC')).toBe(false)
    expect(matchesPlate('77-RB-234', '')).toBe(true)
  })

  it('structured ID filters are exact (no prefix matches), search is substring', () => {
    expect(matchesId('104821', '104821')).toBe(true)
    expect(matchesId('104821', ' 104821 ')).toBe(true)
    expect(matchesId('104821', '10482')).toBe(false)
    expect(matchesId('CHG-20261130-000001', 'chg-20261130-000001')).toBe(true)
    expect(matchesId('104821', undefined)).toBe(true)
    expect(idContains('CHG-20261130-000001', '000001')).toBe(true)
  })
})

const ev = (eventType, previousStatus, status) => ({ eventType, previousStatus, status })

describe('event groups (spec §6)', () => {
  it('activation = ACTIVATED/REACTIVATED with a non-ACTIVE → ACTIVE transition', () => {
    expect(inEventGroup(ev('SUBSCRIPTION_ACTIVATED', 'PENDING', 'ACTIVE'), 'activation')).toBe(true)
    expect(inEventGroup(ev('SUBSCRIPTION_REACTIVATED', 'NO_BALANCE', 'ACTIVE'), 'activation')).toBe(true)
    // An ACTIVE → ACTIVE "reactivation" is not a transition: not counted again.
    expect(inEventGroup(ev('SUBSCRIPTION_REACTIVATED', 'ACTIVE', 'ACTIVE'), 'activation')).toBe(false)
    // Creation is a different metric from the first activation.
    expect(inEventGroup(ev('SUBSCRIPTION_CREATED', null, 'PENDING'), 'activation')).toBe(false)
    expect(inEventGroup(ev('SUBSCRIPTION_CREATED', null, 'PENDING'), 'creation')).toBe(true)
  })

  it('a reactivation is counted once — as activation, never as creation', () => {
    const e = ev('SUBSCRIPTION_REACTIVATED', 'INACTIVE', 'ACTIVE')
    const groups = (['activation', 'deactivation', 'creation']).filter((g) => inEventGroup(e, g))
    expect(groups).toEqual(['activation'])
  })

  it('deactivation = leaving ACTIVE; expiration/cancellation only when they cause that transition', () => {
    expect(inEventGroup(ev('SUBSCRIPTION_DEACTIVATED', 'ACTIVE', 'NO_BALANCE'), 'deactivation')).toBe(true)
    expect(inEventGroup(ev('SUBSCRIPTION_EXPIRED', 'ACTIVE', 'INACTIVE'), 'deactivation')).toBe(true)
    expect(inEventGroup(ev('SUBSCRIPTION_CANCELLED', 'ACTIVE', 'CANCELLED'), 'deactivation')).toBe(true)
    // Cancellation of an already inactive subscription is not an extra deactivation.
    expect(inEventGroup(ev('SUBSCRIPTION_CANCELLED', 'INACTIVE', 'CANCELLED'), 'deactivation')).toBe(false)
    // EXPIRED after DEACTIVATED: the second event has no ACTIVE → non-ACTIVE transition.
    const first = ev('SUBSCRIPTION_DEACTIVATED', 'ACTIVE', 'INACTIVE')
    const second = ev('SUBSCRIPTION_EXPIRED', 'INACTIVE', 'INACTIVE')
    expect([first, second].filter((e) => inEventGroup(e, 'deactivation'))).toHaveLength(1)
  })

  it('all = every event; eventType AND eventGroup', () => {
    const cancelInactive = ev('SUBSCRIPTION_CANCELLED', 'INACTIVE', 'CANCELLED')
    const cancelActive = ev('SUBSCRIPTION_CANCELLED', 'ACTIVE', 'CANCELLED')
    expect(inEventGroup(cancelInactive, 'all')).toBe(true)
    expect(matchesEventFilters(cancelInactive, 'SUBSCRIPTION_CANCELLED', undefined)).toBe(true)
    expect(matchesEventFilters(cancelInactive, 'SUBSCRIPTION_CANCELLED', 'deactivation')).toBe(false)
    expect(matchesEventFilters(cancelActive, 'SUBSCRIPTION_CANCELLED', 'deactivation')).toBe(true)
    expect(matchesEventFilters(cancelActive, 'SUBSCRIPTION_EXPIRED', 'deactivation')).toBe(false)
    expect(matchesEventFilters(cancelActive, undefined, undefined)).toBe(true)
  })
})

describe('sortRows', () => {
  const rows = [
    { id: '9', at: '2026-11-02' },
    { id: '10', at: '2026-11-01' },
    { id: '100', at: '2026-11-02' },
  ]
  it('numeric IDs compare numerically', () => {
    expect(sortRows(rows, (r) => r.id, 'asc', (r) => r.id).map((r) => r.id)).toEqual(['9', '10', '100'])
    expect(sortRows(rows, (r) => r.id, 'desc', (r) => r.id).map((r) => r.id)).toEqual(['100', '10', '9'])
  })
  it('ties are broken by the row ID DESC (stable across pages)', () => {
    expect(sortRows(rows, (r) => r.at, 'desc', (r) => r.id).map((r) => r.id)).toEqual(['100', '9', '10'])
    expect(sortRows(rows, (r) => r.at, 'asc', (r) => r.id).map((r) => r.id)).toEqual(['10', '100', '9'])
  })
  it('does not mutate the input', () => {
    const copy = [...rows]
    sortRows(rows, (r) => r.id, 'asc', (r) => r.id)
    expect(rows).toEqual(copy)
  })
})

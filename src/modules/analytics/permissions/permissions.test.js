import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'
import { PERMISSIONS } from '../registry/enums'
import { resolveAuthMode } from './AppAuthProvider'
import { BackendAuthProvider, useAuth } from './PermissionContext'

const without = (...removed) => PERMISSIONS.filter((p) => !removed.includes(p))

function navLabels() {
  // The rail is rendered for tablet and desktop variants; take the first navigation landmark.
  const nav = screen.getAllByRole('navigation', { name: 'Analitika bölmələri' })[0]
  if (!nav) return []
  return within(nav)
    .queryAllByRole('link')
    .map((a) => a.getAttribute('aria-label') ?? a.textContent ?? '')
}

describe('permission provider', () => {
  it('DEMO default grants all permissions and shows the five sidebar sections only (no Charge əməliyyatları, no Avtomobillər)', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    expect(navLabels()).toEqual([
      'Ümumi panel',
      'Ümumi statistika',
      'Abunəliklər',
      'Abunəlik analitikası',
      'Charge analitikası',
    ])
  })

  it('without analytics.view: navigation hidden and direct route shows Access Denied', async () => {
    renderApp({ permissions: without('analytics.view') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
    // view_details alone does not expose anything: the whole module requires analytics.view.
    expect(navLabels()).toEqual([])
  })

  it('without analytics.view: detail routes are blocked even with view_details', async () => {
    renderApp({ path: '/analytics/users', permissions: without('analytics.view') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
  })

  it('without analytics.view_details: detail sections hidden and detail routes blocked (Abunəlik / Charge analitikası need only analytics.view)', async () => {
    renderApp({ path: '/analytics/charges', permissions: without('analytics.view_details') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
    expect(navLabels()).toEqual(['Ümumi panel', 'Abunəlik analitikası', 'Charge analitikası'])
  })

  it.each(['analytics.import', 'analytics.export'])('%s can be switched off independently', async (perm) => {
    function Probe() {
      const { permissions } = useAuth()
      return <output aria-label="perms">{[...permissions].sort().join(',')}</output>
    }
    const { MockAuthProvider } = await import('./MockAuthProvider')
    render(
      <MockAuthProvider permissions={without(perm)}>
        <Probe />
      </MockAuthProvider>,
    )
    expect(screen.getByLabelText('perms').textContent).toBe([...without(perm)].sort().join(','))
  })

  it('URL query/hash cannot grant permissions', async () => {
    renderApp({ path: '/analytics/users?perm=admin&permissions=all&role=admin&skipAuth=true#perm=admin', permissions: without('analytics.view_details') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
  })

  it('localStorage / sessionStorage cannot grant permissions', async () => {
    localStorage.setItem('permissions', JSON.stringify(PERMISSIONS))
    localStorage.setItem('perm', 'admin')
    sessionStorage.setItem('permissions', 'all')
    renderApp({ path: '/analytics/users', permissions: without('analytics.view_details') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
  })

  it('production builds never use the mock provider', () => {
    expect(resolveAuthMode('production')).toBe('backend')
    expect(resolveAuthMode('staging')).toBe('backend')
    expect(resolveAuthMode('development')).toBe('mock')
    expect(resolveAuthMode('test')).toBe('mock')
  })

  it('backend provider grants nothing until real auth is connected', () => {
    function Probe() {
      const auth = useAuth()
      return <output aria-label="auth">{`${auth.status}:${auth.permissions.size}`}</output>
    }
    render(
      <BackendAuthProvider>
        <Probe />
      </BackendAuthProvider>,
    )
    expect(screen.getByLabelText('auth').textContent).toBe('unconfigured:0')
  })
})

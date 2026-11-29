import { useEffect, useState } from 'react'
import { useAuth } from '@clerk/clerk-react'
import { organizationsApi } from '@/lib/api'

export type CurrentOrganization = {
  id: string
  name: string
  slug: string
  is_personal: boolean
  role: 'admin' | 'owner' | 'estimator' | 'editor' | 'member' | 'viewer' | string
  can_edit: boolean
  can_manage: boolean
}

/**
 * The organization the API is currently scoped to (the Clerk org selected in
 * the switcher, or the personal workspace) and the user's role in it.
 * Refetches whenever the user switches organization.
 */
export function useCurrentOrganization() {
  const { isLoaded, isSignedIn, orgId, orgRole } = useAuth()
  const [organization, setOrganization] = useState<CurrentOrganization | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoaded) return
    if (!isSignedIn) {
      setOrganization(null)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    organizationsApi
      .current()
      .then((org: CurrentOrganization) => {
        if (!cancelled) setOrganization(org)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load organization')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isLoaded, isSignedIn, orgId, orgRole])

  return {
    organization,
    loading,
    error,
    // Until loaded, assume edit is allowed so buttons don't flicker; the API
    // still enforces roles on every write.
    canEdit: organization ? organization.can_edit : true,
    canManage: organization ? organization.can_manage : false,
  }
}

export function roleLabel(role?: string) {
  switch (role) {
    case 'admin':
    case 'owner':
      return 'Admin'
    case 'estimator':
    case 'editor':
    case 'member':
      return 'Estimator'
    case 'viewer':
      return 'Viewer'
    default:
      return role ? role.charAt(0).toUpperCase() + role.slice(1) : ''
  }
}

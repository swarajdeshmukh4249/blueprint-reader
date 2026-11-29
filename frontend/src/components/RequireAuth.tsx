import type { ReactNode } from 'react'
import { RedirectToSignIn, SignedIn, SignedOut } from '@clerk/clerk-react'

/**
 * Wraps signed-in-only pages. Signed-out visitors are sent to sign-in and
 * returned here afterwards, instead of seeing a blank page.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  return (
    <>
      <SignedIn>{children}</SignedIn>
      <SignedOut>
        <RedirectToSignIn />
      </SignedOut>
    </>
  )
}

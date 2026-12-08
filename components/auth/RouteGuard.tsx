"use client"

import { Suspense, useEffect } from "react"
import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { UserRole } from "@/types"
import { PageLoader } from "@/components/ui/spinner"

interface RouteGuardProps {
  children: React.ReactNode
  allowedRoles?: UserRole[]
}

// useSearchParams must sit inside a Suspense boundary in Next 16. We wrap the
// inner guard so the outer component can be used anywhere without forcing
// every consumer to add their own Suspense.
export function RouteGuard(props: RouteGuardProps) {
  return (
    <Suspense fallback={<PageLoader fullScreen />}>
      <RouteGuardInner {...props} />
    </Suspense>
  )
}

function RouteGuardInner({ children, allowedRoles }: RouteGuardProps) {
  const { user, isLoading, isAuthenticated } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Check localStorage token as a fallback to prevent premature redirects
  // right after login when React state hasn't propagated to the new page yet
  const hasToken =
    typeof window !== "undefined" ? !!localStorage.getItem("access_token") : false

  // Centriyon can hand the JWT over via `?token=` on any URL. While the root
  // handler / token landing page is processing it, render the skeleton instead
  // of bouncing the user to /login.
  const tokenInUrl = !!searchParams?.get("token")

  useEffect(() => {
    if (isLoading) return
    if (tokenInUrl) return // let /auth/token finish the handoff

    // Only redirect if no token exists at all — not when token exists but user
    // state is still hydrating (avoids bouncing back to /login after login)
    if (!isAuthenticated && !hasToken) {
      // replace, not push: the blocked page must not stay in history, or the
      // browser's Back lands on it and bounces straight back here forever.
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`)
      return
    }

    if (
      isAuthenticated &&
      allowedRoles &&
      user &&
      user.role !== "spark_internal" &&
      !allowedRoles.includes(user.role)
    ) {
      const roleRoutes: Record<UserRole, string> = {
        admin: "/admin",
        project_manager: "/pm",
        hod: "/hod",
        department_user: "/department",
        spark_internal: "/pm",
      }
      // Fallback matters: an unmapped role made this redirect to undefined,
      // which throws rather than redirecting. replace for the same Back-button
      // reason as the login redirect above.
      router.replace(roleRoutes[user.role] ?? "/pm")
    }
  }, [isLoading, isAuthenticated, hasToken, tokenInUrl, user, router, pathname, allowedRoles])

  if (isLoading) return <PageLoader fullScreen />
  if (tokenInUrl) return <PageLoader fullScreen />

  // Show loader while token exists but user state is still propagating
  if (!isAuthenticated && hasToken) return <PageLoader fullScreen />

  if (!isAuthenticated) return <PageLoader fullScreen />

  // Spark staff hold every permission and are here to look at someone else's
  // workspace, so a per-page role list is not about them. Without this the three
  // allowedRoles-guarded PM pages spin on a loader for ever.
  if (
    allowedRoles &&
    user &&
    user.role !== "spark_internal" &&
    !allowedRoles.includes(user.role)
  ) {
    return <PageLoader fullScreen />
  }

  return <>{children}</>
}

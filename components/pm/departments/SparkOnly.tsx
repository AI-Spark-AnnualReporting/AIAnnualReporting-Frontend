"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { PageLoader } from "@/components/ui/spinner"

/** Shows its children to Spark staff only. Anyone else goes back to the cycle
 *  page. The server refuses the Spark-only calls as well. */
export function SparkOnly({ cycleId, children }: { cycleId: string; children: React.ReactNode }) {
  const { user } = useAuth()
  const router = useRouter()
  const isSpark = user?.role === "spark_internal"

  useEffect(() => {
    if (user && !isSpark) router.replace(`/pm/cycles/${cycleId}`)
  }, [user, isSpark, router, cycleId])

  if (!isSpark) return <PageLoader />
  return <>{children}</>
}

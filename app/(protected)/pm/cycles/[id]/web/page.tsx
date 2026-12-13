import { redirect } from "next/navigation"

/**
 * The old "Web" screen. Its sitemap editor is now the "Pages" tab of the
 * Digital report screen, so bookmarks and old links land there.
 */
export default async function WebPageRedirect({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  redirect(`/pm/cycles/${encodeURIComponent(id)}/digital-report`)
}

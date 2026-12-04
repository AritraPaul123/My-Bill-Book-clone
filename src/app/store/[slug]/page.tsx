import { Metadata } from "next"
import { notFound } from "next/navigation"
import { getStorefrontDataAction } from "@/features/online-orders/actions"
import { StorefrontClientView } from "./storefront-client-view"

interface StorefrontPageProps {
  params: Promise<{
    slug: string
  }>
}

export async function generateMetadata({
  params,
}: StorefrontPageProps): Promise<Metadata> {
  const { slug } = await params
  const { org } = await getStorefrontDataAction(slug)

  if (!org) {
    return {
      title: "Storefront Not Found - myBillBook",
    }
  }

  return {
    title: `${org.name} - Online Storefront & Direct Orders`,
    description: `Browse products and order directly from ${org.name}. Fast delivery and GST invoices available.`,
  }
}

export default async function StorefrontPage({ params }: StorefrontPageProps) {
  const { slug } = await params
  const { org, items, categories, error } = await getStorefrontDataAction(slug)

  if (!org || error) {
    notFound()
  }

  return (
    <StorefrontClientView
      org={org}
      initialItems={items}
      categories={categories}
    />
  )
}

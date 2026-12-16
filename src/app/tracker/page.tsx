'use client'
import { Suspense } from 'react'
import { useAuth } from '@/lib/auth'
import { useItems } from '@/lib/data'
import { ItemTable } from '@/components/ItemTable'
import { ErrorBox, PageHeader, Spinner } from '@/components/ui'

function Inner() {
  const { profile } = useAuth(); const items = useItems()
  return (
    <>
      <PageHeader title="Development & Review Tracker" subtitle="Development completion, BA / consultant / client review, rework and deployment across your projects. Create items from inside a project." />
      {items.isLoading ? <Spinner /> : items.error ? <ErrorBox error={items.error} /> : <ItemTable items={items.data ?? []} showProject meId={profile?.id} />}
    </>
  )
}
export default function TrackerPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

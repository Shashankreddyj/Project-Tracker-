'use client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { AuthProvider } from '@/lib/auth'
import { Toaster } from './ui'
import { Shell } from './Shell'

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } }))
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider><Shell>{children}</Shell><Toaster /></AuthProvider>
    </QueryClientProvider>
  )
}

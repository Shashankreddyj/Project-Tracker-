import type { Metadata } from 'next'
import './globals.css'
import { Providers } from '@/components/Providers'

export const metadata: Metadata = {
  title: 'Project & Module Tracker',
  description: 'Portfolio, module, development and review tracking',
}

const demo = process.env.NEXT_PUBLIC_DEMO === '1'
const csp = [
  "default-src 'self'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
  `script-src 'self' 'unsafe-inline'${demo ? " 'wasm-unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co", "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
].join('; ')

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {process.env.NODE_ENV === 'production' && <meta httpEquiv="Content-Security-Policy" content={csp} />}
        <meta name="referrer" content="strict-origin-when-cross-origin" />
      </head>
      <body><Providers>{children}</Providers></body>
    </html>
  )
}

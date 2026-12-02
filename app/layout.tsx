import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'RSP Pairwise',
  description: 'Tvorba a správa pairwise testovacích scénářů v hostovském režimu nebo s účtem.',
}


export const viewport: Viewport = {
  colorScheme: 'dark light',
  themeColor: '#121316',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="cs"><body>{children}</body></html>
}

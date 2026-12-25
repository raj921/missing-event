import { JetBrains_Mono, Inter } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { Navbar } from "@/components/navbar"
import { cn } from "@/lib/utils"

// The optical size axis gives headlines the tighter Inter Display shapes used in the design.
const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-sans",
})

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontMono.variable,
        "font-sans",
        inter.variable
      )}
    >
      <body className="pb-16 md:pb-0">
        <ThemeProvider>
          <Navbar />
          <main className="mx-auto max-w-280 px-4 pt-8 pb-16 md:pt-16">
            {children}
          </main>
        </ThemeProvider>
      </body>
    </html>
  )
}

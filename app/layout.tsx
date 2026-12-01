import type { Metadata, Viewport } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "糖原監視器",
  description: "看肝糖和肌糖還剩多少，再決定這一餐怎麼吃。",
  applicationName: "糖原監視器",
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: "糖原監視器",
    statusBarStyle: "black-translucent",
  },
  // Next emits mobile-web-app-capable only. iOS still needs the apple- prefix
  // or a home-screen launch keeps the Safari chrome.
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
}

export const viewport: Viewport = {
  themeColor: "#090b10",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  )
}

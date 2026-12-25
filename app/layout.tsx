import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import './globals.css'
export const viewport = { themeColor: '#faf9f6', viewportFit: 'cover' }
export const metadata = {
  manifest: '/manifest.webmanifest',
  icons: {
    icon: { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
    apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
  },
  title: 'TasteDNA · 审美基因',
  description:
    '从摄影、穿搭、室内、建筑、绘画、平面设计、自然与生活中选择喜欢的作品，对比你的色彩与风格偏好，制作个人灵感画册和可分享的作品集。',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}

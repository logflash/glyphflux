import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { themeBootstrap } from '../theme'
import { Copyright, ProjectInfo } from '../DemoHeader'
import { fontFaceCss } from '../catalog'
import { refreshFrameBootstrap } from '../refreshFrame'
import glyphfluxLogoUrl from '../../../assets/glyphflux-logo.svg?url'
import '../../../styles.css'
import '../styles.css'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      {
        name: 'description',
        content: 'Glyphflux morphs the same text smoothly between different fonts.',
      },
    ],
    links: [
      { rel: 'icon', href: glyphfluxLogoUrl, type: 'image/svg+xml', sizes: 'any' },
    ],
  }),
  shellComponent: RootDocument,
  component: Outlet,
})

function RootDocument({ children }: { children: ReactNode }) {
  // A client render after rapid history traversal replaces the HTML attributes.
  const theme = typeof document === 'undefined' ? undefined : document.documentElement.dataset.theme
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <head>
        <script>{themeBootstrap}</script>
        <style data-glyphflux-font-faces>{fontFaceCss}</style>
        <HeadContent />
      </head>
      <body>
        <div className="layout">
          <ProjectInfo />
          {children}
          <Copyright />
        </div>
        <script>{refreshFrameBootstrap}</script>
        <Scripts />
      </body>
    </html>
  )
}

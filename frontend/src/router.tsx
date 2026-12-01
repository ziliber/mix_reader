import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'

import { AppShell } from '@/components/AppShell'
import { HelpPage } from '@/features/help/HelpPage'
import { HomePage } from '@/features/home/HomePage'
import { LibraryPage } from '@/features/library/LibraryPage'
import { ReaderPage } from '@/features/reader/ReaderPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { librarySearchSchema, readerSearchSchema } from '@/lib/search'

const rootRoute = createRootRoute({
  component: () => <AppShell />,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
})

const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/library/$libraryId',
  validateSearch: (search) => librarySearchSchema.parse(search),
  component: LibraryPage,
})

const readerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reader/$fileId',
  validateSearch: (search) => readerSearchSchema.parse(search),
  component: ReaderPage,
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
})

const helpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/help',
  component: HelpPage,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  libraryRoute,
  readerRoute,
  settingsRoute,
  helpRoute,
])

export const router = createRouter({ routeTree, defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

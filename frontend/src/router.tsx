import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'

import { AppShell } from '@/components/AppShell'
import { AISettingsPage } from '@/features/ai/AISettingsPage'
import { IndexPage } from '@/features/ai/IndexPage'
import { RagPage } from '@/features/ai/RagPage'
import { HelpPage } from '@/features/help/HelpPage'
import { HomePage } from '@/features/home/HomePage'
import { LibraryPage } from '@/features/library/LibraryPage'
import { CollectionsPage } from '@/features/organization/CollectionsPage'
import { OrganizationPage } from '@/features/organization/OrganizationPage'
import { ReaderPage } from '@/features/reader/ReaderPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { SplitPage } from '@/features/split/SplitPage'
import { TasksPage } from '@/features/tasks/TasksPage'
import { indexSearchSchema, librarySearchSchema, readerSearchSchema } from '@/lib/search'

const rootRoute = createRootRoute({
  component: () => <AppShell />,
})

const homeRoute = createRoute({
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

const aiSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ai',
  component: AISettingsPage,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/index',
  validateSearch: (search) => indexSearchSchema.parse(search),
  component: IndexPage,
})

const ragRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/rag',
  validateSearch: (search) => indexSearchSchema.parse(search),
  component: RagPage,
})

const organizeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/organize',
  component: OrganizationPage,
})

const collectionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/collections',
  component: CollectionsPage,
})

const tasksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/tasks',
  component: TasksPage,
})

const splitRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/split',
  component: SplitPage,
})

const helpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/help',
  component: HelpPage,
})

const routeTree = rootRoute.addChildren([
  homeRoute,
  libraryRoute,
  readerRoute,
  settingsRoute,
  aiSettingsRoute,
  indexRoute,
  ragRoute,
  organizeRoute,
  collectionsRoute,
  tasksRoute,
  splitRoute,
  helpRoute,
])

export const router = createRouter({ routeTree, defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

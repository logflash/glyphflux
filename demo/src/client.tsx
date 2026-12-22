import { RouterProvider } from '@tanstack/react-router'
import { hydrateStart } from '@tanstack/react-start/client'
import { createRoot, hydrateRoot } from 'react-dom/client'

// A second Forward can change the route while the first document's scripts
// are downloading. Only hydrate markup that belongs to the current route.
const language = document.querySelector<HTMLOptionElement>('select option[selected]')?.value
const role = document.querySelector<HTMLElement>('[data-view-demo]')?.dataset.viewDemo
const renderedPath = role ? `/${language}/view/${role}` : `/${language}`
void hydrateStart().then(async (router) => {
  // Loading the route chunk is asynchronous. Check *after* it resolves,
  // including traversals before RouterProvider subscribed to history.
  if (router.state.location.href !== router.history.location.href) await router.load()
  const app = <RouterProvider router={router} />
  if (language && renderedPath !== router.state.location.pathname.replace(/\/$/, '')) {
    createRoot(document).render(app)
  } else {
    hydrateRoot(document, app)
  }
})

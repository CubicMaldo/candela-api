import { useSyncExternalStore } from 'react'

function subscribe(onChange) {
  addEventListener('popstate', onChange)
  return () => removeEventListener('popstate', onChange)
}

const getLocation = () => location.pathname + location.search

export function useLocation() {
  const href = useSyncExternalStore(subscribe, getLocation)
  const url = new URL(href, location.origin)
  return { path: url.pathname.replace(/\/+$/, '') || '/', query: url.searchParams }
}

export function navigate(to, { replace = false } = {}) {
  if (to === getLocation()) return
  history[replace ? 'replaceState' : 'pushState'](null, '', to)
  dispatchEvent(new PopStateEvent('popstate'))
  if (!replace) scrollTo(0, 0)
}

export function Link({ to, onClick, ...props }) {
  function follow(e) {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(to)
  }
  return <a href={to} onClick={follow} {...props} />
}

export function match(pattern, path) {
  const keys = []
  const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, key) => {
    keys.push(key)
    return '([^/]+)'
  }) + '$')
  const found = path.match(regex)
  return found && Object.fromEntries(keys.map((key, i) => [key, decodeURIComponent(found[i + 1])]))
}

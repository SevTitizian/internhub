import { useEffect } from 'react'

/** Name the browser tab after the page, so history and tabs are easy to tell apart. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · InternHub`
  }, [title])
}

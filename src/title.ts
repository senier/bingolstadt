import {APP_NAME} from './config'

/** The browser's sharing dialog lists windows and tabs by title, so make ours unmistakable there. */
export const TARGET_LABEL = '👉 SHARE THIS'

let normal = document.title
let marked = false

export const setTitle = (title: string) => {
  normal = title
  if (!marked) document.title = title
}
/** Show the sharing label until the returned function is called. */
export const markAsTarget = () => {
  marked = true
  document.title = `${TARGET_LABEL} · ${APP_NAME}`
  return () => {
    marked = false
    document.title = normal
  }
}

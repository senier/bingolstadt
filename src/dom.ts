type Child = Node | string | false | null | undefined
type Props = Record<string, unknown>

/** Tiny element builder. Text always goes in as text, never as HTML. */
export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k in el && k !== 'list') (el as unknown as Props)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  el.append(...children.filter((c): c is Node | string => c !== false && c != null))
  return el
}

/** Replaces the contents of `el` only when `deps` changed, so typing and focus survive updates. */
export const section = (el: HTMLElement) => {
  let last = ''
  return (deps: unknown, build: () => Child[]) => {
    const key = JSON.stringify(deps)
    if (key === last) return
    last = key
    el.replaceChildren(...build().filter((c): c is Node | string => c !== false && c != null))
  }
}

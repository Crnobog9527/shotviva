// `host`: where the fallback field is put. Inside a modal (drawer or dialog) it must be an element
// of the modal, or the focus trap takes the selection away before the copy command runs.
export async function copyText(value: string, host: HTMLElement = document.body): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    // Older WebViews (WeChat) without the async clipboard: a hidden field and the copy command.
    const field = document.createElement('textarea')
    field.value = value
    field.setAttribute('readonly', '')
    field.style.cssText = 'position:fixed;opacity:0'
    host.append(field)
    field.select()
    const ok = document.execCommand('copy')
    field.remove()
    return ok
  }
}

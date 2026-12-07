interface DocumentPictureInPicture {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>
}

/** Chrome/Edge's Document Picture-in-Picture: an always-on-top window that can hold any HTML. */
const dpip = (window as unknown as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture

export const pipSupported = !!dpip

/** Open an always-on-top window carrying this page's styles, with an empty #root to render into. */
export async function openPipWindow(width: number, height: number): Promise<{ win: Window; root: HTMLElement }> {
  const win = await dpip!.requestWindow({ width, height })
  for (const node of document.head.querySelectorAll('link[rel="stylesheet"], style')) {
    if (node instanceof HTMLLinkElement) {
      const link = win.document.createElement('link')
      link.rel = 'stylesheet'
      link.href = node.href // absolute: the PiP document has no useful base URL
      win.document.head.appendChild(link)
    } else {
      win.document.head.appendChild(node.cloneNode(true))
    }
  }
  win.document.title = 'Twenty-One'
  win.document.documentElement.classList.add('is-widget', 'in-pip')
  const root = win.document.createElement('div')
  root.id = 'root'
  win.document.body.appendChild(root)
  return { win, root }
}

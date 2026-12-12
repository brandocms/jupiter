/** Measure every canvas before writing heights. Rows never span canvases. */
export default function equalizeRows(groups, measure, mark = false) {
  const rows = []
  for (const elements of groups) {
    let row
    for (const el of elements) {
      const rect = el.getBoundingClientRect()
      if (!row || rect.top !== row.top) {
        row = { top: rect.top, height: 0, elements: [] }
        rows.push(row)
      }
      row.height = Math.max(row.height, measure(el, rect))
      row.elements.push(el)
    }
  }
  for (const { elements, height } of rows) {
    const minHeight = height + 'px'
    for (const el of elements) {
      el.style.minHeight = minHeight
      if (mark && !el.hasAttribute('data-eq-height-elements-adjusted')) {
        el.setAttribute('data-eq-height-elements-adjusted', 'true')
      }
    }
  }
}

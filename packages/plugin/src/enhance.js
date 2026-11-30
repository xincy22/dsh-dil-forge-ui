/**
 * DIL — client-side progressive interaction enhancers.
 *
 * Pure DOM/SVG interactions that belong on the browser thread rather than in
 * the sandboxed Worker:
 *   1. Carousel prev/next circular chevron buttons + smooth mouse drag scroll;
 *   2. Chart 120fps hover crosshair, point halo, and floating tooltip card
 *      (for bar, line, area, combo, scatter, numeric, donut, and pie charts);
 *   3. Responsive `.dil-board` canvas auto-scaling.
 *
 * Every listener and DOM overlay created here is registered on a disposer list
 * and cleaned up automatically when React re-renders or unmounts the fence.
 *
 * @module dil-plugin/enhance
 */

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Scale any wide `.dil-board` canvas inside `root` down to fit its container. */
export function fitBoardsIn(root) {
  if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return
  const boards = root.querySelectorAll('.dil-board')
  for (const board of boards) {
    const canvas = board.querySelector('.dil-board-canvas')
    if (canvas === null || canvas === undefined) continue
    canvas.style.transform = ''
    canvas.style.transformOrigin = ''
    const naturalHeight = typeof board.getAttribute === 'function' ? board.getAttribute('data-dil-height') : null
    board.style.height = naturalHeight ? naturalHeight + 'px' : ''
    board.style.overflow = ''
    const available = board.clientWidth
    const needed = canvas.scrollWidth
    if (needed > available && available > 0) {
      const scale = available / needed
      canvas.style.transform = 'scale(' + scale + ')'
      canvas.style.transformOrigin = 'top left'
      board.style.height = Math.ceil(canvas.scrollHeight * scale) + 'px'
      board.style.overflow = 'hidden'
    }
  }
}

function enhanceCarousels(root, cleanups) {
  const carousels = root.querySelectorAll('.dil-carousel')
  for (const carousel of carousels) {
    const track = carousel.querySelector('.dil-carousel-track')
    if (!track) continue
    const prevBtn = carousel.querySelector('[data-carousel-nav="prev"]')
    const nextBtn = carousel.querySelector('[data-carousel-nav="next"]')

    const syncButtons = () => {
      const maxScroll = Math.max(0, (track.scrollWidth || 0) - (track.clientWidth || 0))
      const left = track.scrollLeft || 0
      if (prevBtn) {
        if (left <= 2) prevBtn.setAttribute('data-hidden', 'true')
        else prevBtn.removeAttribute('data-hidden')
      }
      if (nextBtn) {
        if (maxScroll <= 2 || left >= maxScroll - 2) nextBtn.setAttribute('data-hidden', 'true')
        else nextBtn.removeAttribute('data-hidden')
      }
    }

    const scrollStep = (dir) => {
      const step = Math.max(210, Math.round((track.clientWidth || 400) * 0.65))
      if (typeof track.scrollBy === 'function') {
        track.scrollBy({ left: dir * step, behavior: 'smooth' })
      } else {
        track.scrollLeft = Math.max(0, (track.scrollLeft || 0) + dir * step)
        syncButtons()
      }
    }

    const onPrev = () => scrollStep(-1)
    const onNext = () => scrollStep(1)
    if (prevBtn) {
      prevBtn.addEventListener('click', onPrev)
      cleanups.push(() => prevBtn.removeEventListener('click', onPrev))
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', onNext)
      cleanups.push(() => nextBtn.removeEventListener('click', onNext))
    }
    track.addEventListener('scroll', syncButtons, { passive: true })
    cleanups.push(() => track.removeEventListener('scroll', syncButtons))

    /* Smooth mouse drag-to-scroll on desktop without breaking clicks on links/buttons. */
    let dragging = false
    let moved = false
    let suppressClick = false
    let startX = 0
    let startLeft = 0
    const onDown = (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return
      if (ev.button !== 0) return
      if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button,a,input,select,textarea')) return
      dragging = true
      moved = false
      startX = ev.clientX
      startLeft = track.scrollLeft || 0
    }
    const onMove = (ev) => {
      if (!dragging) return
      const dx = ev.clientX - startX
      if (!moved && Math.abs(dx) > 4) {
        moved = true
        track.classList.add('dil-carousel-dragging')
      }
      if (moved) {
        track.scrollLeft = startLeft - dx
      }
    }
    const onUp = () => {
      if (!dragging) return
      dragging = false
      if (moved) {
        moved = false
        suppressClick = true
        track.classList.remove('dil-carousel-dragging')
      }
    }
    const onTrackClick = (ev) => {
      if (!suppressClick) return
      suppressClick = false
      if (typeof ev.preventDefault === 'function') ev.preventDefault()
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation()
    }
    track.addEventListener('pointerdown', onDown)
    track.addEventListener('click', onTrackClick, true)
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      cleanups.push(() => {
        onUp()
        track.removeEventListener('pointerdown', onDown)
        track.removeEventListener('click', onTrackClick, true)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      })
    } else {
      cleanups.push(() => {
        onUp()
        track.removeEventListener('pointerdown', onDown)
        track.removeEventListener('click', onTrackClick, true)
      })
    }

    syncButtons()
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncButtons)
      ro.observe(track)
      cleanups.push(() => ro.disconnect())
    }
  }
}

function formatTooltipNum(value, format) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '0'
  const rounded = Math.abs(num) >= 1000
    ? String(Math.round(num))
    : Math.abs(num) >= 100
      ? String(Math.round(num * 10) / 10)
      : String(Math.round(num * 100) / 100)
  if (format === 'currency') return '$' + rounded
  if (format === 'percent') return rounded + '%'
  return rounded
}

function buildTooltipDom(doc, title, rows) {
  const frag = doc.createDocumentFragment()
  if (title) {
    const head = doc.createElement('div')
    head.className = 'dil-chart-tooltip-title'
    head.textContent = title
    frag.appendChild(head)
  }
  for (const row of rows) {
    const line = doc.createElement('div')
    line.className = 'dil-chart-tooltip-row'
    const dot = doc.createElement('span')
    dot.className = 'dil-chart-tooltip-dot'
    dot.style.background = row.color
    const label = doc.createElement('span')
    label.className = 'dil-chart-tooltip-name'
    label.textContent = row.name
    const val = doc.createElement('strong')
    val.className = 'dil-chart-tooltip-val'
    val.textContent = row.value
    line.appendChild(dot)
    line.appendChild(label)
    line.appendChild(val)
    frag.appendChild(line)
  }
  return frag
}

function enhanceCharts(root, cleanups) {
  const doc = root.ownerDocument || (typeof document !== 'undefined' ? document : null)
  if (!doc || typeof doc.createElement !== 'function') return
  const frames = root.querySelectorAll('.dil-chart-frame[data-dil-chart]')
  for (const frame of frames) {
    let meta
    try { meta = JSON.parse(frame.getAttribute('data-dil-chart') || '') } catch { continue }
    const svg = frame.querySelector('svg.dil-chart-svg')
    if (!svg) continue

    const tooltip = doc.createElement('div')
    tooltip.className = 'dil-el dil-chart-tooltip'
    tooltip.setAttribute('data-visible', 'false')
    frame.appendChild(tooltip)

    const hoverLayer = typeof doc.createElementNS === 'function'
      ? doc.createElementNS(SVG_NS, 'g')
      : null
    if (hoverLayer) {
      hoverLayer.setAttribute('class', 'dil-chart-hover-layer')
      svg.appendChild(hoverLayer)
    }

    const clearHover = () => {
      tooltip.setAttribute('data-visible', 'false')
      if (hoverLayer) hoverLayer.replaceChildren()
    }

    const placeTooltip = (relX, relY, boxW, boxH) => {
      tooltip.setAttribute('data-visible', 'true')
      const tipW = tooltip.offsetWidth || 140
      const tipH = tooltip.offsetHeight || 56
      const flipLeft = relX + tipW + 18 > boxW && relX - tipW - 14 > 0
      const left = flipLeft ? Math.max(6, relX - tipW - 14) : Math.min(Math.max(6, boxW - tipW - 6), relX + 14)
      const top = Math.max(6, Math.min(Math.max(6, boxH - tipH - 6), relY - tipH / 2))
      tooltip.style.left = Math.round(left) + 'px'
      tooltip.style.top = Math.round(top) + 'px'
    }

    const onMove = (ev) => {
      const rect = svg.getBoundingClientRect()
      if (!rect || rect.width <= 0 || rect.height <= 0) return
      const frameRect = frame.getBoundingClientRect()
      const relX = ev.clientX - frameRect.left
      const relY = ev.clientY - frameRect.top

      if (meta.kind === 'cartesian' && Array.isArray(meta.columns) && meta.columns.length > 0) {
        const vx = ((ev.clientX - rect.left) / rect.width) * meta.w
        if (vx < meta.left - 18 || vx > meta.w - meta.right + 18) { clearHover(); return }
        let best = meta.columns[0]
        let bestDist = Math.abs(vx - best.x)
        for (let i = 1; i < meta.columns.length; i += 1) {
          const dist = Math.abs(vx - meta.columns[i].x)
          if (dist < bestDist) { best = meta.columns[i]; bestDist = dist }
        }
        if (hoverLayer) {
          hoverLayer.replaceChildren()
          const hasPointSeries = best.items.some((it) => it.type !== 'bar')
          if (hasPointSeries) {
            const guide = doc.createElementNS(SVG_NS, 'line')
            guide.setAttribute('class', 'dil-chart-crosshair')
            guide.setAttribute('x1', String(best.x))
            guide.setAttribute('x2', String(best.x))
            guide.setAttribute('y1', String(meta.top))
            guide.setAttribute('y2', String(meta.h - meta.bottom))
            hoverLayer.appendChild(guide)
            for (const item of best.items) {
              if (item.type === 'bar') continue
              const ring = doc.createElementNS(SVG_NS, 'circle')
              ring.setAttribute('class', 'dil-chart-hover-dot')
              ring.setAttribute('cx', String(item.x))
              ring.setAttribute('cy', String(item.y))
              ring.setAttribute('r', '5')
              ring.style.fill = item.color
              hoverLayer.appendChild(ring)
            }
          }
        }
        const suffix = meta.unit ? ' ' + meta.unit : ''
        tooltip.replaceChildren(buildTooltipDom(doc, best.label, best.items.map((it) => ({
          color: it.color,
          name: it.name,
          value: it.text + suffix,
        }))))
        const anchorX = (best.x / meta.w) * rect.width + (rect.left - frameRect.left)
        const avgY = best.items.reduce((sum, it) => sum + it.y, 0) / best.items.length
        const ptY = (avgY / meta.h) * rect.height + (rect.top - frameRect.top)
        const hasPointSeries = best.items.some((it) => it.type !== 'bar')
        const anchorY = hasPointSeries ? ptY : Math.max(ptY, Math.min(relY, frameRect.height - 36))
        placeTooltip(anchorX, anchorY, frameRect.width, frameRect.height)
        return
      }

      if (meta.kind === 'numeric' && Array.isArray(meta.series) && meta.series.length > 0) {
        const vx = ((ev.clientX - rect.left) / rect.width) * meta.w
        if (vx < meta.left || vx > meta.w - meta.right) { clearHover(); return }
        const ratio = (vx - meta.left) / Math.max(1, meta.plotW)
        const rawX = meta.xMin + ratio * (meta.xMax - meta.xMin)
        const rows = []
        const dots = []
        for (const s of meta.series) {
          if (!Array.isArray(s.pts) || s.pts.length === 0) continue
          const pts = s.pts.length > 1 ? s.pts.slice().sort((a, b) => a.rawX - b.rawX) : s.pts
          let interpY = pts[0].rawY
          if (rawX <= pts[0].rawX) interpY = pts[0].rawY
          else if (rawX >= pts[pts.length - 1].rawX) interpY = pts[pts.length - 1].rawY
          else {
            for (let i = 0; i < pts.length - 1; i += 1) {
              const a = pts[i]
              const b = pts[i + 1]
              if (rawX >= a.rawX && rawX <= b.rawX) {
                const t = b.rawX === a.rawX ? 0 : (rawX - a.rawX) / (b.rawX - a.rawX)
                interpY = a.rawY + t * (b.rawY - a.rawY)
                break
              }
            }
          }
          let normY
          if (meta.yLog === true) {
            const lo = Math.log10(Math.max(1e-9, meta.yMin))
            const hi = Math.log10(Math.max(1e-9, meta.yMax))
            const cur = Math.log10(Math.max(1e-9, interpY))
            normY = (cur - lo) / Math.max(1e-9, hi - lo)
          } else {
            normY = (interpY - meta.yMin) / Math.max(1e-9, meta.yMax - meta.yMin)
          }
          const cy = meta.top + meta.plotH - normY * meta.plotH
          dots.push({ x: vx, y: cy, color: s.color })
          rows.push({
            color: s.color,
            name: s.name,
            value: formatTooltipNum(interpY, meta.valueFormat) + (meta.unit ? ' ' + meta.unit : ''),
          })
        }
        if (hoverLayer) {
          hoverLayer.replaceChildren()
          const guide = doc.createElementNS(SVG_NS, 'line')
          guide.setAttribute('class', 'dil-chart-crosshair')
          guide.setAttribute('x1', vx.toFixed(1))
          guide.setAttribute('x2', vx.toFixed(1))
          guide.setAttribute('y1', String(meta.top))
          guide.setAttribute('y2', String(meta.h - meta.bottom))
          hoverLayer.appendChild(guide)
          for (const d of dots) {
            const ring = doc.createElementNS(SVG_NS, 'circle')
            ring.setAttribute('class', 'dil-chart-hover-dot')
            ring.setAttribute('cx', d.x.toFixed(1))
            ring.setAttribute('cy', d.y.toFixed(1))
            ring.setAttribute('r', '5')
            ring.style.fill = d.color
            hoverLayer.appendChild(ring)
          }
        }
        const xTitle = formatTooltipNum(rawX, '') + (meta.xLabel ? ' · ' + meta.xLabel.replace(/\s*\(.*\)$/, '') : '')
        tooltip.replaceChildren(buildTooltipDom(doc, xTitle, rows))
        const anchorY = dots.length > 0
          ? (dots[0].y / meta.h) * rect.height + (rect.top - frameRect.top)
          : relY
        placeTooltip(relX, anchorY, frameRect.width, frameRect.height)
        return
      }

      if (meta.kind === 'radial' && Array.isArray(meta.slices) && meta.slices.length > 0) {
        const vx = ((ev.clientX - rect.left) / rect.width) * meta.size
        const vy = ((ev.clientY - rect.top) / rect.height) * meta.size
        const dx = vx - meta.cx
        const dy = vy - meta.cy
        const dist = Math.hypot(dx, dy)
        const minR = Number.isFinite(meta.innerRadius) ? meta.innerRadius : 28
        const maxR = Number.isFinite(meta.outerRadius) ? meta.outerRadius + 5 : 72
        if (dist < minR || dist > maxR) { clearHover(); return }
        let angle = Math.atan2(dy, dx) + Math.PI / 2
        if (angle < 0) angle += Math.PI * 2
        const hit = meta.slices.find((s) => angle >= s.start && angle <= s.end) || meta.slices[meta.slices.length - 1]
        if (!hit) { clearHover(); return }
        const suffix = meta.unit ? ' ' + meta.unit : ''
        tooltip.replaceChildren(buildTooltipDom(doc, hit.label, [{
          color: hit.color,
          name: hit.pct + '%',
          value: hit.text + suffix,
        }]))
        placeTooltip(relX, relY, frameRect.width, frameRect.height)
      }
    }

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', clearHover)
    cleanups.push(() => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', clearHover)
      tooltip.remove()
      if (hoverLayer) hoverLayer.remove()
    })
  }
}

function enhanceScrollableTabs(root, cleanups) {
  const bars = root.querySelectorAll('.dil-tabs-bar, .dil-segmented')
  for (const bar of bars) {
    const syncEdges = () => {
      const maxScroll = Math.max(0, (bar.scrollWidth || 0) - (bar.clientWidth || 0))
      const left = bar.scrollLeft || 0
      if (maxScroll > 2 && left > 2) bar.setAttribute('data-overflow-left', 'true')
      else bar.removeAttribute('data-overflow-left')
      if (maxScroll > 2 && left < maxScroll - 2) bar.setAttribute('data-overflow-right', 'true')
      else bar.removeAttribute('data-overflow-right')
    }

    const onWheel = (ev) => {
      const maxScroll = Math.max(0, (bar.scrollWidth || 0) - (bar.clientWidth || 0))
      if (maxScroll <= 2) return
      const scale = ev.deltaMode === 1 ? 16 : 1
      const delta = (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * scale
      if (!delta) return
      const next = Math.max(0, Math.min(maxScroll, (bar.scrollLeft || 0) + delta))
      if (next !== (bar.scrollLeft || 0)) {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        bar.scrollLeft = next
        syncEdges()
      }
    }

    const onClick = (ev) => {
      const btn = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null
      if (btn && typeof btn.scrollIntoView === 'function') {
        try { btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' }) } catch {}
      }
    }

    bar.addEventListener('scroll', syncEdges, { passive: true })
    bar.addEventListener('wheel', onWheel, { passive: false })
    bar.addEventListener('click', onClick)
    cleanups.push(() => {
      bar.removeEventListener('scroll', syncEdges)
      bar.removeEventListener('wheel', onWheel)
      bar.removeEventListener('click', onClick)
    })

    syncEdges()
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncEdges)
      ro.observe(bar)
      cleanups.push(() => ro.disconnect())
    }
  }
}

/** Attach carousel navigation, scrollable tab bars, chart hover tooltips, and board scaling. */
export function enhanceDilRoot(root) {
  if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return () => {}
  const cleanups = []
  fitBoardsIn(root)
  if (typeof ResizeObserver === 'function') {
    let lastWidth = root.clientWidth
    const ro = new ResizeObserver(() => {
      if (root.clientWidth === lastWidth) return
      lastWidth = root.clientWidth
      fitBoardsIn(root)
    })
    ro.observe(root)
    cleanups.push(() => ro.disconnect())
  }
  enhanceCarousels(root, cleanups)
  enhanceScrollableTabs(root, cleanups)
  enhanceCharts(root, cleanups)
  return () => {
    for (let i = cleanups.length - 1; i >= 0; i -= 1) {
      try { cleanups[i]() } catch {}
    }
  }
}

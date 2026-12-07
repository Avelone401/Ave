import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { PanelId } from '@/domain'
import { useWorkspaceStore } from '@/state'
import styles from './FloatingPanel.module.css'

const SMALL_IDLE_DELAY_MS = 2500

type FloatingPanelProps = {
  id: PanelId
  title: string
  containerRef: RefObject<HTMLDivElement | null>
  orientation?: 'vertical' | 'horizontal'
  defaultAnchor?: 'top-left' | 'bottom-center' | 'top-right' | 'bottom-right'
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  resizable?: boolean
  smallContent?: ReactNode
  children: ReactNode
}

type DragSession = {
  pointerId: number
  startClientX: number
  startClientY: number
  originX: number
  originY: number
  maxX: number
  maxY: number
}

type ResizeEdge = 'left' | 'right' | 'bottom' | 'bottom-right'

type ResizeSession = {
  pointerId: number
  edge: ResizeEdge
  startClientX: number
  startClientY: number
  originX: number
  originY: number
  originWidth: number
  originHeight: number
  wasAutoPositioned: boolean
  containerWidth: number
  containerHeight: number
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** Draggable & optionally resizable floating panel (Normal -> Small -> Hidden, no close X). */
export function FloatingPanel({
  id,
  title,
  containerRef,
  orientation = 'vertical',
  defaultAnchor = 'top-left',
  minWidth = 140,
  maxWidth = 340,
  minHeight,
  maxHeight,
  resizable = orientation === 'vertical',
  smallContent,
  children,
}: FloatingPanelProps) {
  const panel = useWorkspaceStore((state) => state.panels[id])
  const layersPanel = useWorkspaceStore((state) => state.panels.layers)
  const colorPanel = useWorkspaceStore((state) => state.panels.color)
  const quickMenuPanel = useWorkspaceStore((state) => state.panels['quick-menu'])
  const cyclePanelMode = useWorkspaceStore((state) => state.cyclePanelMode)
  const setPanelMode = useWorkspaceStore((state) => state.setPanelMode)
  const movePanel = useWorkspaceStore((state) => state.movePanel)
  const resizePanel = useWorkspaceStore((state) => state.resizePanel)

  const panelRef = useRef<HTMLElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const resizeRef = useRef<ResizeSession | null>(null)
  const [isDimmed, setIsDimmed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [containerBounds, setContainerBounds] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setContainerBounds({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        })
      }
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(el)
    return () => obs.disconnect()
  }, [containerRef])

  useEffect(() => {
    if (panel.mode !== 'small') {
      setIsDimmed(false)
      return
    }
    if (isHovered) {
      setIsDimmed(false)
      return
    }
    const timer = window.setTimeout(() => {
      setIsDimmed(true)
    }, SMALL_IDLE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [panel.mode, isHovered])

  if (panel.mode === 'hidden') {
    return null
  }

  const isSmall = panel.mode === 'small'
  const canResize = resizable && !isSmall
  const canResizeHeight =
    canResize && minHeight !== undefined && maxHeight !== undefined
  const isAutoPositioned = panel.x < 0 || panel.y < 0
  const anchorClass = isAutoPositioned
    ? defaultAnchor === 'bottom-center'
      ? styles.bottomCenter
      : defaultAnchor === 'top-right'
        ? styles.topRight
        : defaultAnchor === 'bottom-right'
          ? styles.bottomRight
          : ''
    : ''

  function handleHeaderPointerDown(event: React.PointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    if (event.target instanceof Element && event.target.closest('button')) return

    const panelEl = panelRef.current
    const containerEl = containerRef.current
    if (!panelEl || !containerEl) return

    const panelRect = panelEl.getBoundingClientRect()
    const containerRect = containerEl.getBoundingClientRect()

    const originX = panelRect.left - containerRect.left
    const originY = panelRect.top - containerRect.top
    const maxX = Math.max(0, containerRect.width - panelRect.width)
    const maxY = Math.max(0, containerRect.height - panelRect.height)

    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX,
      originY,
      maxX,
      maxY,
    }
  }

  function handleHeaderPointerMove(event: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return

    const nextX = clamp(drag.originX + (event.clientX - drag.startClientX), 0, drag.maxX)
    const nextY = clamp(drag.originY + (event.clientY - drag.startClientY), 0, drag.maxY)
    movePanel(id, nextX, nextY)
  }

  function handleHeaderPointerUp(event: React.PointerEvent<HTMLElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
  }

  function handleResizePointerDown(
    edge: ResizeEdge,
    event: React.PointerEvent<HTMLDivElement>,
  ) {
    if (event.button !== 0 || !canResize) return
    event.stopPropagation()

    const panelEl = panelRef.current
    const containerEl = containerRef.current
    if (!panelEl || !containerEl) return

    const panelRect = panelEl.getBoundingClientRect()
    const containerRect = containerEl.getBoundingClientRect()

    event.currentTarget.setPointerCapture(event.pointerId)
    resizeRef.current = {
      pointerId: event.pointerId,
      edge,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: panelRect.left - containerRect.left,
      originY: panelRect.top - containerRect.top,
      originWidth: panelRect.width,
      originHeight: panelRect.height,
      wasAutoPositioned: isAutoPositioned,
      containerWidth: containerRect.width,
      containerHeight: containerRect.height,
    }
  }

  function handleResizePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const session = resizeRef.current
    if (!session || session.pointerId !== event.pointerId) return

    const dx = event.clientX - session.startClientX
    const dy = event.clientY - session.startClientY

    let nextWidth = panel.width
    let nextHeight = panel.height

    if (session.edge === 'left') {
      const rightEdge = session.originX + session.originWidth
      const allowedMaxW = Math.min(maxWidth, rightEdge)
      const clampedW = clamp(session.originWidth - dx, minWidth, Math.max(minWidth, allowedMaxW))
      nextWidth = clampedW
      if (!session.wasAutoPositioned) {
        const nextX = clamp(rightEdge - clampedW, 0, Math.max(0, rightEdge - minWidth))
        movePanel(id, nextX, session.originY)
      }
    } else if (session.edge === 'right' || session.edge === 'bottom-right') {
      const availableW = session.wasAutoPositioned
        ? maxWidth
        : session.containerWidth - session.originX
      const allowedMaxW = Math.min(maxWidth, Math.max(minWidth, availableW))
      nextWidth = clamp(session.originWidth + dx, minWidth, allowedMaxW)
    }

    if (
      canResizeHeight &&
      (session.edge === 'bottom' || session.edge === 'bottom-right') &&
      minHeight !== undefined &&
      maxHeight !== undefined
    ) {
      const allowedMaxH = Math.min(
        maxHeight,
        Math.max(minHeight, session.containerHeight - session.originY),
      )
      nextHeight = clamp(session.originHeight + dy, minHeight, allowedMaxH)
    }

    resizePanel(id, nextWidth, nextHeight)
  }

  function handleResizePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (resizeRef.current?.pointerId !== event.pointerId) return
    resizeRef.current = null
  }

  function handleResizeReset() {
    resizePanel(id, undefined, undefined)
  }

  const measuredWidth = panelRef.current?.offsetWidth || minWidth
  const cw = containerBounds.width
  const ch = containerBounds.height
  const isCompactHeight = ch > 0 && ch < 740

  const layersAutoAnchored = layersPanel.x < 0 || layersPanel.y < 0
  const colorAutoAnchored = colorPanel.x < 0 || colorPanel.y < 0
  const quickMenuAutoAnchored = quickMenuPanel.x < 0 || quickMenuPanel.y < 0
  const liftColorAboveQuickMenu =
    cw > 0 &&
    cw < 680 &&
    colorAutoAnchored &&
    quickMenuAutoAnchored &&
    quickMenuPanel.mode !== 'hidden'
  const bottomRightReserve = liftColorAboveQuickMenu ? 60 : 16

  let adaptiveMaxHeight: string | undefined
  if (orientation === 'vertical' && !isSmall && ch > 0) {
    if (anchorClass && defaultAnchor === 'top-right') {
      const available = Math.max(240, ch - (16 + bottomRightReserve + 12))
      let cap = ch - 32
      if (colorAutoAnchored && colorPanel.mode === 'normal') {
        cap = Math.max(150, Math.floor(available * 0.44))
      } else if (colorAutoAnchored && colorPanel.mode === 'small') {
        cap = Math.max(150, ch - bottomRightReserve - 80)
      }
      adaptiveMaxHeight = `${cap}px`
    } else if (anchorClass && defaultAnchor === 'bottom-right') {
      const available = Math.max(240, ch - (16 + bottomRightReserve + 12))
      let cap = ch - 16 - bottomRightReserve
      if (layersAutoAnchored && layersPanel.mode === 'normal') {
        cap = Math.max(170, Math.floor(available * 0.56))
      } else if (layersAutoAnchored && layersPanel.mode === 'small') {
        cap = Math.max(170, ch - bottomRightReserve - 80)
      }
      adaptiveMaxHeight = `${cap}px`
    } else if (!anchorClass) {
      const isDefaultBrushesY = id === 'brushes' && (panel.y === 380 || panel.y === 420)
      const baseTop =
        isDefaultBrushesY && isCompactHeight
          ? Math.min(panel.y, Math.max(204, Math.round(ch * 0.37)))
          : Math.max(8, panel.y)
      const clampedTop = Math.min(baseTop, Math.max(8, ch - 120))
      adaptiveMaxHeight = `${Math.max(120, ch - clampedTop - 12)}px`
    }
  }

  const sizeStyle: React.CSSProperties | undefined =
    !isSmall && (panel.width || panel.height || adaptiveMaxHeight)
      ? {
          width: panel.width ? `${panel.width}px` : undefined,
          height: panel.height ? `${panel.height}px` : undefined,
          maxHeight: adaptiveMaxHeight,
        }
      : undefined

  let positionStyle: React.CSSProperties | undefined
  if (anchorClass) {
    if (defaultAnchor === 'bottom-right' && liftColorAboveQuickMenu) {
      positionStyle = {
        bottom: `${bottomRightReserve}px`,
        ...sizeStyle,
      }
    } else if (
      defaultAnchor === 'bottom-center' &&
      cw >= 680 &&
      cw < 880 &&
      colorAutoAnchored &&
      colorPanel.mode === 'normal'
    ) {
      // Shift bottom-center Quick Menu left of the Color panel on mid-narrow viewports.
      positionStyle = {
        left: '16px',
        transform: 'none',
        ...sizeStyle,
      }
    } else {
      positionStyle = sizeStyle
    }
  } else {
    const rawX = Math.max(8, panel.x)
    const isDefaultBrushesY = id === 'brushes' && (panel.y === 380 || panel.y === 420)
    const rawY =
      isDefaultBrushesY && isCompactHeight
        ? Math.min(panel.y, Math.max(204, Math.round(ch * 0.37)))
        : Math.max(8, panel.y)
    const clampedX = cw > 0 ? clamp(rawX, 8, Math.max(8, cw - measuredWidth - 8)) : rawX
    const clampedY = ch > 0 ? clamp(rawY, 8, Math.max(8, ch - (isSmall ? 64 : 120))) : rawY
    positionStyle = {
      left: `${clampedX}px`,
      top: `${clampedY}px`,
      ...sizeStyle,
    }
  }

  const rootClassName = [
    styles.panel,
    orientation === 'horizontal' ? styles.horizontal : styles.vertical,
    isSmall ? styles.small : styles.normal,
    isSmall && isDimmed ? styles.dimmed : '',
    anchorClass,
  ]
    .filter(Boolean)
    .join(' ')

  const cycleLabel = isSmall ? `${title} panelini gizle` : `${title} panelini küçült`
  const expandLabel = `${title} panelini büyüt`

  function handleSmallDoubleClick(event: React.MouseEvent<HTMLElement>) {
    if (!isSmall) return
    if (
      event.target instanceof Element &&
      event.target.closest(`button.${styles.cycleButton}`)
    ) {
      return
    }
    event.stopPropagation()
    setPanelMode(id, 'normal')
  }

  return (
    <section
      ref={panelRef}
      className={rootClassName}
      style={positionStyle}
      aria-label={title}
      data-panel-id={id}
      data-panel-mode={panel.mode}
      title={isSmall ? 'Büyütmek için çift tıklayın' : undefined}
      onDoubleClick={handleSmallDoubleClick}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
    >
      <header
        className={styles.header}
        title={isSmall ? 'Sürükle · Büyütmek için çift tıkla' : undefined}
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
      >
        {orientation === 'vertical' ? (
          <>
            {!isSmall && <span className={styles.title}>{title}</span>}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
              {isSmall && (
                <button
                  type="button"
                  className={styles.cycleButton}
                  onClick={() => setPanelMode(id, 'normal')}
                  aria-label={expandLabel}
                  title={`${expandLabel} (veya çift tıklayın)`}
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                    <path d="M5 2V8M2 5H8" stroke="currentColor" strokeWidth="1.2" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className={styles.cycleButton}
                onClick={() => cyclePanelMode(id)}
                aria-label={cycleLabel}
                title={cycleLabel}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 5H8" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
            </div>
          </>
        ) : (
          <span className={styles.grip} aria-hidden="true">
            <svg width="6" height="14" viewBox="0 0 6 14" fill="currentColor">
              <circle cx="1.5" cy="2.5" r="1" />
              <circle cx="4.5" cy="2.5" r="1" />
              <circle cx="1.5" cy="7" r="1" />
              <circle cx="4.5" cy="7" r="1" />
              <circle cx="1.5" cy="11.5" r="1" />
              <circle cx="4.5" cy="11.5" r="1" />
            </svg>
          </span>
        )}
      </header>

      <div className={styles.body}>{isSmall && smallContent ? smallContent : children}</div>

      {orientation === 'horizontal' && (
        <>
          {isSmall && (
            <button
              type="button"
              className={styles.cycleButton}
              onClick={() => setPanelMode(id, 'normal')}
              aria-label={expandLabel}
              title={`${expandLabel} (veya çift tıklayın)`}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M5 2V8M2 5H8" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className={styles.cycleButton}
            onClick={() => cyclePanelMode(id)}
            aria-label={cycleLabel}
            title={cycleLabel}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M2 5H8" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
        </>
      )}

      {canResize && (
        <>
          <div
            className={`${styles.resizeHandle} ${styles.resizeLeft}`}
            onPointerDown={(event) => handleResizePointerDown('left', event)}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            onDoubleClick={handleResizeReset}
            title="Genişliği ayarla (sıfırlamak için çift tıklayın)"
          />
          <div
            className={`${styles.resizeHandle} ${styles.resizeRight}`}
            onPointerDown={(event) => handleResizePointerDown('right', event)}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            onDoubleClick={handleResizeReset}
            title="Genişliği ayarla (sıfırlamak için çift tıklayın)"
          />
          {canResizeHeight && (
            <div
              className={`${styles.resizeHandle} ${styles.resizeBottom}`}
              onPointerDown={(event) => handleResizePointerDown('bottom', event)}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              onDoubleClick={handleResizeReset}
              title="Yüksekliği ayarla (sıfırlamak için çift tıklayın)"
            />
          )}
          <div
            className={`${styles.resizeHandle} ${styles.resizeCorner}`}
            onPointerDown={(event) =>
              handleResizePointerDown(canResizeHeight ? 'bottom-right' : 'right', event)
            }
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            onDoubleClick={handleResizeReset}
            aria-label={`${title} boyutunu ayarla`}
            title="Boyutu ayarla (sıfırlamak için çift tıklayın)"
          />
        </>
      )}
    </section>
  )
}

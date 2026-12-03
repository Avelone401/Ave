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

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** Draggable floating panel implementing Normal -> Small -> Hidden (no close X). */
export function FloatingPanel({
  id,
  title,
  containerRef,
  orientation = 'vertical',
  defaultAnchor = 'top-left',
  smallContent,
  children,
}: FloatingPanelProps) {
  const panel = useWorkspaceStore((state) => state.panels[id])
  const cyclePanelMode = useWorkspaceStore((state) => state.cyclePanelMode)
  const movePanel = useWorkspaceStore((state) => state.movePanel)

  const panelRef = useRef<HTMLElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const [isDimmed, setIsDimmed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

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

  const positionStyle = anchorClass
    ? undefined
    : {
        left: `${Math.max(0, panel.x)}px`,
        top: `${Math.max(0, panel.y)}px`,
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

  return (
    <section
      ref={panelRef}
      className={rootClassName}
      style={positionStyle}
      aria-label={title}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
    >
      <header
        className={styles.header}
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
      >
        {orientation === 'vertical' ? (
          <>
            {!isSmall && <span className={styles.title}>{title}</span>}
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
      )}
    </section>
  )
}

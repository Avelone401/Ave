import { useEffect, useRef, useState } from 'react'
import { useDrawingStore, useHomeStore, useWorkspaceStore } from '@/state'
import type { InfoDialogKind } from './InfoDialog'
import styles from './MenuBar.module.css'

export type DrawingMenuActions = {
  onNewDocument: () => void
  onExport: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  onFitView: () => void
}

type MenuId = 'ave' | 'dosya' | 'duzenle' | 'gorunum' | 'yardim'

type MenuEntry =
  | {
      type: 'item'
      label: string
      shortcut?: string
      checked?: boolean
      disabled?: boolean
      onSelect: () => void
    }
  | { type: 'divider' }

type MenuBarProps = {
  actions: DrawingMenuActions
  onOpenDialog: (kind: InfoDialogKind) => void
}

/** Integrated top menu bar containing only implemented actions (Rule 004). */
export function MenuBar({ actions, onOpenDialog }: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null)
  const navRef = useRef<HTMLElement>(null)

  const goHome = useHomeStore((state) => state.goHome)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)
  const canUndo = useDrawingStore((state) => state.strokes.length > 0)
  const canRedo = useDrawingStore((state) => state.redoStack.length > 0)

  const toolsMode = useWorkspaceStore((state) => state.panels.tools.mode)
  const quickMenuMode = useWorkspaceStore((state) => state.panels['quick-menu'].mode)
  const togglePanelVisible = useWorkspaceStore((state) => state.togglePanelVisible)
  const resetWorkspaceLayout = useWorkspaceStore((state) => state.resetWorkspaceLayout)
  const setFocusMode = useWorkspaceStore((state) => state.setFocusMode)

  useEffect(() => {
    if (!openMenu) return

    function handlePointerDown(event: PointerEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenu(null)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenu])

  const menus: Array<{ id: MenuId; label: string; items: MenuEntry[] }> = [
    {
      id: 'ave',
      label: 'AVE',
      items: [
        { type: 'item', label: 'Ana Menü', onSelect: goHome },
        { type: 'divider' },
        { type: 'item', label: 'Hakkında', onSelect: () => onOpenDialog('about') },
      ],
    },
    {
      id: 'dosya',
      label: 'Dosya',
      items: [
        {
          type: 'item',
          label: 'Yeni Çizim',
          shortcut: 'Ctrl+N',
          onSelect: actions.onNewDocument,
        },
        {
          type: 'item',
          label: 'PNG Dışa Aktar...',
          shortcut: 'Ctrl+E',
          onSelect: actions.onExport,
        },
      ],
    },
    {
      id: 'duzenle',
      label: 'Düzenle',
      items: [
        {
          type: 'item',
          label: 'Geri Al',
          shortcut: 'Ctrl+Z',
          disabled: !canUndo,
          onSelect: undo,
        },
        {
          type: 'item',
          label: 'İleri Al',
          shortcut: 'Ctrl+Y',
          disabled: !canRedo,
          onSelect: redo,
        },
      ],
    },
    {
      id: 'gorunum',
      label: 'Görünüm',
      items: [
        {
          type: 'item',
          label: 'Yakınlaştır',
          shortcut: 'Ctrl++',
          onSelect: actions.onZoomIn,
        },
        {
          type: 'item',
          label: 'Uzaklaştır',
          shortcut: 'Ctrl+-',
          onSelect: actions.onZoomOut,
        },
        {
          type: 'item',
          label: 'Gerçek Boyut (%100)',
          shortcut: 'Ctrl+0',
          onSelect: actions.onResetZoom,
        },
        {
          type: 'item',
          label: 'Tuvali Sığdır',
          shortcut: 'Ctrl+1',
          onSelect: actions.onFitView,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Araç Paneli',
          checked: toolsMode !== 'hidden',
          onSelect: () => togglePanelVisible('tools'),
        },
        {
          type: 'item',
          label: 'Hızlı Menü',
          shortcut: 'Q',
          checked: quickMenuMode !== 'hidden',
          onSelect: () => togglePanelVisible('quick-menu'),
        },
        {
          type: 'item',
          label: 'Panel Düzenini Sıfırla',
          onSelect: resetWorkspaceLayout,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Odak Modu',
          shortcut: 'Tab',
          onSelect: () => setFocusMode(true),
        },
      ],
    },
    {
      id: 'yardim',
      label: 'Yardım',
      items: [
        { type: 'item', label: 'Kısayollar', onSelect: () => onOpenDialog('shortcuts') },
      ],
    },
  ]

  return (
    <nav ref={navRef} className={styles.menuBar} aria-label="Ana menü">
      {menus.map((menu) => {
        const isOpen = openMenu === menu.id
        return (
          <div key={menu.id} className={styles.menuGroup}>
            <button
              type="button"
              className={`${styles.trigger} ${isOpen ? styles.triggerOpen : ''}`}
              aria-expanded={isOpen}
              onClick={() => setOpenMenu((prev) => (prev === menu.id ? null : menu.id))}
              onPointerEnter={() => {
                if (openMenu !== null && openMenu !== menu.id) {
                  setOpenMenu(menu.id)
                }
              }}
            >
              {menu.label}
            </button>

            {isOpen && (
              <div className={styles.dropdown} role="menu">
                {menu.items.map((entry, idx) =>
                  entry.type === 'divider' ? (
                    <div key={`div-${idx}`} className={styles.divider} role="separator" />
                  ) : (
                    <button
                      key={entry.label}
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      disabled={entry.disabled}
                      onClick={() => {
                        setOpenMenu(null)
                        entry.onSelect()
                      }}
                    >
                      <span className={styles.checkSlot} aria-hidden="true">
                        {entry.checked ? '✓' : ''}
                      </span>
                      <span className={styles.itemLabel}>{entry.label}</span>
                      {entry.shortcut && (
                        <span className={styles.itemShortcut}>{entry.shortcut}</span>
                      )}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}

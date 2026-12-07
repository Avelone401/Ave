import { useEffect, useRef, useState } from 'react'
import { isIdentityTransform, type EffectBankId } from '@/domain'
import { useDrawingStore, useHomeStore, useWorkspaceStore } from '@/state'
import type { InfoDialogKind } from './InfoDialog'
import styles from './MenuBar.module.css'

export type DrawingMenuActions = {
  onNewDocument: () => void
  onOpen: () => void
  onImportImage: () => void
  onSave: () => void
  onSaveAs: () => void
  onExport: () => void
  onExportJpeg: () => void
  onExportSvgDocument: () => void
  onExportSvgLayer: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  onFitView: () => void
  onCut: () => void
  onCopy: () => void
  onPaste: () => void
  onDeleteSelection: () => void
  onInvertSelection: () => void
  onSelectSubject?: () => void
  onScanObjects?: () => void
  onRefineSelection?: () => void
  onDeselect: () => void
  onOpenEffectsStudio: (opts?: {
    bankId?: EffectBankId
    effectId?: string
    categoryId?: string
  }) => void
  onRepeatLastEffect: () => void
  lastEffectLabel: string | null
  onQuickInvert: () => void
  onQuickGrayscale: () => void
  onDefringe: () => void
  onRemoveBackground: () => void
  onMergeLayerDown?: () => void
  onOpenUpscale: (scope: 'document' | 'layer') => void
}

type MenuId =
  | 'ave'
  | 'dosya'
  | 'duzenle'
  | 'gorunum'
  | 'katman'
  | 'efektler'
  | 'yardim'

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
  const canUndo = useDrawingStore(
    (state) =>
      state.ops.length > 0 ||
      (state.selection !== null && !isIdentityTransform(state.selection.transform)),
  )
  const canRedo = useDrawingStore((state) => state.redoStack.length > 0)
  const hasSelection = useDrawingStore((state) => state.selection !== null)
  const hasClipboard = useDrawingStore((state) => state.clipboard !== null)

  const layers = useDrawingStore((state) => state.layers)
  const activeLayerId = useDrawingStore((state) => state.activeLayerId)
  const isolatedLayerId = useDrawingStore((state) => state.isolatedLayerId)
  const addLayer = useDrawingStore((state) => state.addLayer)
  const deleteLayer = useDrawingStore((state) => state.deleteLayer)
  const toggleLayerVisibility = useDrawingStore((state) => state.toggleLayerVisibility)
  const toggleLayerLock = useDrawingStore((state) => state.toggleLayerLock)
  const toggleLayerAlphaLock = useDrawingStore((state) => state.toggleLayerAlphaLock)
  const toggleLayerClippingMask = useDrawingStore((state) => state.toggleLayerClippingMask)
  const toggleIsolateLayer = useDrawingStore((state) => state.toggleIsolateLayer)
  const moveActiveLayer = useDrawingStore((state) => state.moveActiveLayer)

  const toolsMode = useWorkspaceStore((state) => state.panels.tools.mode)
  const brushesMode = useWorkspaceStore((state) => state.panels.brushes.mode)
  const layersMode = useWorkspaceStore((state) => state.panels.layers.mode)
  const colorMode = useWorkspaceStore((state) => state.panels.color.mode)
  const quickMenuMode = useWorkspaceStore((state) => state.panels['quick-menu'].mode)
  const togglePanelVisible = useWorkspaceStore((state) => state.togglePanelVisible)
  const resetWorkspaceLayout = useWorkspaceStore((state) => state.resetWorkspaceLayout)
  const setFocusMode = useWorkspaceStore((state) => state.setFocusMode)

  const activeLayerIndex = layers.findIndex((l) => l.id === activeLayerId)
  const activeLayer = activeLayerIndex >= 0 ? layers[activeLayerIndex] : undefined
  const canMoveUp = activeLayerIndex >= 0 && activeLayerIndex < layers.length - 1
  const canMoveDown = activeLayerIndex > 0
  const canMergeDown =
    activeLayerIndex > 0 &&
    activeLayer !== undefined &&
    !activeLayer.locked &&
    !layers[activeLayerIndex - 1].locked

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
          label: 'Aç...',
          shortcut: 'Ctrl+O',
          onSelect: actions.onOpen,
        },
        {
          type: 'item',
          label: 'Görsel İçe Aktar...',
          shortcut: 'Ctrl+I',
          onSelect: actions.onImportImage,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Kaydet',
          shortcut: 'Ctrl+S',
          onSelect: actions.onSave,
        },
        {
          type: 'item',
          label: 'Farklı Kaydet...',
          shortcut: 'Ctrl+Shift+S',
          onSelect: actions.onSaveAs,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'PNG Dışa Aktar...',
          shortcut: 'Ctrl+E',
          onSelect: actions.onExport,
        },
        {
          type: 'item',
          label: 'JPG Dışa Aktar...',
          shortcut: 'Ctrl+Shift+E',
          onSelect: actions.onExportJpeg,
        },
        {
          type: 'item',
          label: 'SVG Vektör Dışa Aktar...',
          onSelect: actions.onExportSvgDocument,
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
        { type: 'divider' },
        {
          type: 'item',
          label: 'Kes',
          shortcut: 'Ctrl+X',
          disabled: !hasSelection,
          onSelect: actions.onCut,
        },
        {
          type: 'item',
          label: 'Kopyala',
          shortcut: 'Ctrl+C',
          disabled: !hasSelection,
          onSelect: actions.onCopy,
        },
        {
          type: 'item',
          label: 'Yapıştır',
          shortcut: 'Ctrl+V',
          disabled: !hasClipboard,
          onSelect: actions.onPaste,
        },
        {
          type: 'item',
          label: 'Sil',
          shortcut: 'Delete',
          disabled: !hasSelection,
          onSelect: actions.onDeleteSelection,
        },
        { type: 'divider' },
        ...(actions.onSelectSubject
          ? [
              {
                type: 'item' as const,
                label: 'Özneyi Seç (Otomatik)',
                onSelect: actions.onSelectSubject,
              },
            ]
          : []),
        ...(actions.onScanObjects
          ? [
              {
                type: 'item' as const,
                label: 'Objeleri Tara',
                onSelect: actions.onScanObjects,
              },
            ]
          : []),
        ...(actions.onRefineSelection
          ? [
              {
                type: 'item' as const,
                label: 'Seçim Kenarını İyileştir',
                disabled: !hasSelection,
                onSelect: actions.onRefineSelection,
              },
            ]
          : []),
        {
          type: 'item',
          label: 'Seçimi Ters Çevir',
          shortcut: 'Ctrl+Shift+I',
          disabled: !hasSelection,
          onSelect: actions.onInvertSelection,
        },
        {
          type: 'item',
          label: 'Seçimi Kaldır',
          shortcut: 'Ctrl+D',
          disabled: !hasSelection,
          onSelect: actions.onDeselect,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Belgeyi Büyüt (Upscale)...',
          onSelect: () => actions.onOpenUpscale('document'),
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
          label: 'Fırçalar Paneli',
          shortcut: 'F',
          checked: brushesMode !== 'hidden',
          onSelect: () => togglePanelVisible('brushes'),
        },
        {
          type: 'item',
          label: 'Katmanlar Paneli',
          shortcut: 'L',
          checked: layersMode !== 'hidden',
          onSelect: () => togglePanelVisible('layers'),
        },
        {
          type: 'item',
          label: 'Renk Paneli',
          shortcut: 'C',
          checked: colorMode !== 'hidden',
          onSelect: () => togglePanelVisible('color'),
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
      id: 'katman',
      label: 'Katman',
      items: [
        {
          type: 'item',
          label: 'Yeni Katman',
          shortcut: 'Ctrl+Shift+N',
          onSelect: addLayer,
        },
        {
          type: 'item',
          label: 'Katmanı Sil',
          disabled: layers.length <= 1,
          onSelect: () => deleteLayer(activeLayerId),
        },
        {
          type: 'item',
          label: 'Alttakiyle Birleştir',
          shortcut: 'Ctrl+M',
          disabled: !canMergeDown,
          onSelect: () => actions.onMergeLayerDown?.(),
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Görünürlüğü Değiştir',
          onSelect: () => toggleLayerVisibility(activeLayerId),
        },
        {
          type: 'item',
          label: 'Kilidi Değiştir',
          onSelect: () => toggleLayerLock(activeLayerId),
        },
        {
          type: 'item',
          label: 'Alfa Kilidi',
          checked: Boolean(activeLayer?.alphaLock),
          onSelect: () => toggleLayerAlphaLock(activeLayerId),
        },
        {
          type: 'item',
          label: 'Kırpma Maskesi',
          checked: Boolean(activeLayer?.clippingMask),
          disabled: activeLayerIndex <= 0,
          onSelect: () => toggleLayerClippingMask(activeLayerId),
        },
        {
          type: 'item',
          label: isolatedLayerId === activeLayerId ? 'İzolasyondan Çık' : 'Katmanı İzole Et',
          checked: isolatedLayerId === activeLayerId,
          shortcut: 'Alt+Tık',
          onSelect: () => toggleIsolateLayer(activeLayerId),
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Katmanı Yukarı Taşı',
          disabled: !canMoveUp,
          onSelect: () => moveActiveLayer(1),
        },
        {
          type: 'item',
          label: 'Katmanı Aşağı Taşı',
          disabled: !canMoveDown,
          onSelect: () => moveActiveLayer(-1),
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Saçak Temizle (Defringe)',
          onSelect: actions.onDefringe,
        },
        {
          type: 'item',
          label: 'Arka Planı Kaldır',
          onSelect: actions.onRemoveBackground,
        },
        {
          type: 'item',
          label: 'Katmanı SVG Olarak Dışa Aktar...',
          onSelect: actions.onExportSvgLayer,
        },
        {
          type: 'item',
          label: 'Katmanı Büyüt (Upscale)...',
          onSelect: () => actions.onOpenUpscale('layer'),
        },
      ],
    },
    {
      id: 'efektler',
      label: 'Efektler',
      items: [
        {
          type: 'item',
          label: 'Efekt Stüdyosu...',
          shortcut: 'Ctrl+Shift+F',
          onSelect: () => actions.onOpenEffectsStudio(),
        },
        {
          type: 'item',
          label: 'Görüntü Büyüt (Upscale)...',
          onSelect: () => actions.onOpenUpscale('document'),
        },
        {
          type: 'item',
          label: actions.lastEffectLabel
            ? `Son Efekti Tekrarla (${actions.lastEffectLabel})`
            : 'Son Efekti Tekrarla',
          disabled: !actions.lastEffectLabel,
          onSelect: actions.onRepeatLastEffect,
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Gauss Bulanıklığı...',
          onSelect: () =>
            actions.onOpenEffectsStudio({ effectId: 'local:gaussian-blur' }),
        },
        {
          type: 'item',
          label: 'Parlaklık ve Kontrast...',
          onSelect: () =>
            actions.onOpenEffectsStudio({ effectId: 'local:brightness-contrast' }),
        },
        {
          type: 'item',
          label: 'Ton / Doygunluk (HSV)...',
          onSelect: () => actions.onOpenEffectsStudio({ effectId: 'local:hsv' }),
        },
        {
          type: 'item',
          label: 'Keskinleştir...',
          onSelect: () => actions.onOpenEffectsStudio({ effectId: 'local:sharpen' }),
        },
        {
          type: 'item',
          label: 'Film & Renk Bankası...',
          onSelect: () => actions.onOpenEffectsStudio({ bankId: 'analog-film' }),
        },
        {
          type: 'item',
          label: 'İllüstrasyon & Çizgi Bankası...',
          onSelect: () => actions.onOpenEffectsStudio({ bankId: 'illustration' }),
        },
        {
          type: 'item',
          label: 'Piksel & Retro Bankası...',
          onSelect: () => actions.onOpenEffectsStudio({ bankId: 'retro-pixel' }),
        },
        {
          type: 'item',
          label: 'Optik & Bozulma Bankası...',
          onSelect: () => actions.onOpenEffectsStudio({ bankId: 'optical-warp' }),
        },
        {
          type: 'item',
          label: "Sanatsal Efektler (G'MIC)...",
          onSelect: () =>
            actions.onOpenEffectsStudio({ bankId: 'gmic', categoryId: 'Sanatsal' }),
        },
        { type: 'divider' },
        {
          type: 'item',
          label: 'Renkleri Ters Çevir',
          onSelect: actions.onQuickInvert,
        },
        {
          type: 'item',
          label: 'Gri Tonlama',
          onSelect: actions.onQuickGrayscale,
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

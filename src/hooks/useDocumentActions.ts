import { useCallback, type RefObject } from 'react'
import {
  DEFAULT_DOCUMENT_DPI,
  createDefaultLayer,
  extractDocumentNameFromPath,
} from '@/domain'
import {
  decodeImageBytesToDimensions,
  decodeOraBytes,
  type CanvasSurfaceHandle,
} from '@/canvas'
import {
  clearAutosaveDraft,
  openDocumentDialog,
  openImageDialog,
  saveOraAs,
  writeOraFile,
} from '@/platform/files'
import { useDrawingStore, useHomeStore } from '@/state'

/** Prompts to open `.ora`, `.png`, or `.jpg` and loads it into the drawing store. */
export async function openDocumentWithDialog(): Promise<boolean> {
  const opened = await openDocumentDialog()
  if (!opened) return false

  const lower = opened.name.toLowerCase()
  const displayName = extractDocumentNameFromPath(opened.path ?? opened.name)

  if (lower.endsWith('.ora')) {
    const parsed = await decodeOraBytes(opened.bytes)
    useDrawingStore.getState().loadDocument({
      width: parsed.width,
      height: parsed.height,
      dpi: parsed.dpi,
      layers: parsed.layers.map((item) => item.layer),
      activeLayerId: parsed.activeLayerId,
      activeBrushId: parsed.activeBrushId,
      filePath: opened.path,
      documentName: displayName,
      layerBitmaps: parsed.layers.map((item) => ({
        layerId: item.layer.id,
        pngBytes: item.pngBytes,
        offsetX: item.offsetX,
        offsetY: item.offsetY,
      })),
      isDirty: false,
    })
  } else {
    const mime = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.bmp')
          ? 'image/bmp'
          : 'image/jpeg'
    const decoded = await decodeImageBytesToDimensions(opened.bytes, mime)
    const layer = createDefaultLayer(1)
    useDrawingStore.getState().loadDocument({
      width: decoded.width,
      height: decoded.height,
      dpi: DEFAULT_DOCUMENT_DPI,
      layers: [layer],
      activeLayerId: layer.id,
      filePath: null,
      documentName: displayName,
      layerBitmaps: [
        {
          layerId: layer.id,
          pngBytes: decoded.pngBytes,
          offsetX: 0,
          offsetY: 0,
        },
      ],
      isDirty: false,
    })
  }

  await clearAutosaveDraft().catch(() => {
    // Non-fatal cleanup
  })

  if (useHomeStore.getState().view !== 'drawing') {
    useHomeStore.getState().openRecoveredDocument()
  }
  return true
}

/** Coordinates Save, Save As, Open, Export, and New Document actions for DrawingView. */
export function useDocumentActions(canvasRef: RefObject<CanvasSurfaceHandle | null>) {
  const openNewDocument = useHomeStore((state) => state.openNewDocument)

  const handleSaveAs = useCallback(async (): Promise<boolean> => {
    const canvas = canvasRef.current
    if (!canvas) return false
    canvas.applySelectionTransform()

    const { documentName } = useDrawingStore.getState()
    const bytes = await canvas.serializeOra()
    const savedPath = await saveOraAs(bytes, `${documentName}.ora`)
    if (!savedPath) return false

    useDrawingStore
      .getState()
      .markDocumentSaved(savedPath, extractDocumentNameFromPath(savedPath))
    await clearAutosaveDraft().catch(() => {})
    return true
  }, [canvasRef])

  const handleSave = useCallback(async (): Promise<boolean> => {
    const canvas = canvasRef.current
    if (!canvas) return false
    canvas.applySelectionTransform()

    const { filePath } = useDrawingStore.getState()
    if (filePath && filePath.toLowerCase().endsWith('.ora')) {
      const bytes = await canvas.serializeOra()
      const wrote = await writeOraFile(filePath, bytes)
      if (wrote) {
        useDrawingStore.getState().markDocumentSaved(filePath)
        await clearAutosaveDraft().catch(() => {})
        return true
      }
    }

    return handleSaveAs()
  }, [canvasRef, handleSaveAs])

  const handleOpen = useCallback(() => {
    void openDocumentWithDialog().catch((err) => {
      console.error('Dosya açma hatası:', err)
    })
  }, [])

  const handleImportImage = useCallback(() => {
    void openImageDialog()
      .then((opened) => {
        if (!opened) return
        return canvasRef.current?.importImageFile(opened.name, opened.bytes)
      })
      .catch((err) => {
        console.error('Görsel içe aktarma hatası:', err)
      })
  }, [canvasRef])

  const handleNewDocument = useCallback(() => {
    void clearAutosaveDraft().catch(() => {})
    openNewDocument()
  }, [openNewDocument])

  return {
    onNewDocument: handleNewDocument,
    onOpen: handleOpen,
    onImportImage: handleImportImage,
    onSave: () => {
      void handleSave().catch((err) => {
        console.error('Kaydetme hatası:', err)
      })
    },
    onSaveAs: () => {
      void handleSaveAs().catch((err) => {
        console.error('Farklı kaydetme hatası:', err)
      })
    },
    onExport: () => canvasRef.current?.exportPng(),
    onExportJpeg: () => canvasRef.current?.exportJpeg(),
  }
}

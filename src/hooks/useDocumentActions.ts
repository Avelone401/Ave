import { useCallback, type RefObject } from 'react'
import {
  DEFAULT_DOCUMENT_DPI,
  createDefaultLayer,
  extractDocumentNameFromPath,
  type RecentFile,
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
  readFileBytesByPath,
  saveOraAs,
  writeOraFile,
} from '@/platform/files'
import { useDrawingStore, useHomeStore } from '@/state'

async function loadDocumentBytesIntoStore(input: {
  bytes: Uint8Array
  path: string | null
  name: string
  thumbnailDataUrl?: string | null
}) {
  const lower = input.name.toLowerCase()
  const displayName = extractDocumentNameFromPath(input.path ?? input.name)

  if (lower.endsWith('.ora')) {
    const parsed = await decodeOraBytes(input.bytes)
    useDrawingStore.getState().loadDocument({
      width: parsed.width,
      height: parsed.height,
      dpi: parsed.dpi,
      layers: parsed.layers.map((item) => item.layer),
      activeLayerId: parsed.activeLayerId,
      activeBrushId: parsed.activeBrushId,
      filePath: input.path,
      documentName: displayName,
      layerBitmaps: parsed.layers.map((item) => ({
        layerId: item.layer.id,
        pngBytes: item.pngBytes,
        offsetX: item.offsetX,
        offsetY: item.offsetY,
      })),
      isDirty: false,
    })

    if (input.path) {
      useHomeStore.getState().recordRecentFile({
        id: input.path,
        path: input.path,
        filename: displayName,
        width: parsed.width,
        height: parsed.height,
        dpi: parsed.dpi,
        lastEditedIso: new Date().toISOString(),
        thumbnailDataUrl: input.thumbnailDataUrl ?? null,
      })
    }
  } else {
    const mime = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.bmp')
          ? 'image/bmp'
          : 'image/jpeg'
    const decoded = await decodeImageBytesToDimensions(input.bytes, mime)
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
}

/** Prompts to open `.ora`, `.png`, `.jpg`, `.webp`, or `.bmp` and loads it into the drawing store. */
export async function openDocumentWithDialog(): Promise<boolean> {
  const opened = await openDocumentDialog()
  if (!opened) return false

  await loadDocumentBytesIntoStore({
    bytes: opened.bytes,
    path: opened.path,
    name: opened.name,
  })
  return true
}

/** Opens a persisted RecentFile entry by path; removes missing entries and shows a Turkish notice. */
export async function openRecentFileByPath(file: RecentFile): Promise<boolean> {
  const bytes = await readFileBytesByPath(file.path)
  if (!bytes) {
    useHomeStore.getState().removeRecentFileEntry(file.id)
    useHomeStore
      .getState()
      .setHomeNotice(`"${file.filename}" dosyası diskte bulunamadı ve listeden kaldırıldı.`)
    return false
  }

  try {
    await loadDocumentBytesIntoStore({
      bytes,
      path: file.path,
      name: file.path,
      thumbnailDataUrl: file.thumbnailDataUrl,
    })
    return true
  } catch {
    useHomeStore
      .getState()
      .setHomeNotice(`"${file.filename}" açılamadı; dosya bozuk veya desteklenmiyor.`)
    return false
  }
}

/** Coordinates Save, Save As, Open, Export, and New Document actions for DrawingView. */
export function useDocumentActions(canvasRef: RefObject<CanvasSurfaceHandle | null>) {
  const openNewDocumentDialog = useHomeStore((state) => state.openNewDocumentDialog)

  const recordSavedDoc = useCallback(
    (savedPath: string, name: string) => {
      const ds = useDrawingStore.getState()
      const thumb = canvasRef.current?.captureThumbnailDataUrl(160) ?? null
      useHomeStore.getState().recordRecentFile({
        id: savedPath,
        path: savedPath,
        filename: name,
        width: ds.documentWidth,
        height: ds.documentHeight,
        dpi: ds.documentDpi,
        lastEditedIso: new Date().toISOString(),
        thumbnailDataUrl: thumb,
      })
    },
    [canvasRef],
  )

  const handleSaveAs = useCallback(async (): Promise<boolean> => {
    const canvas = canvasRef.current
    if (!canvas) return false
    canvas.applySelectionTransform()

    const { documentName } = useDrawingStore.getState()
    const bytes = await canvas.serializeOra()
    const savedPath = await saveOraAs(bytes, `${documentName}.ora`)
    if (!savedPath) return false

    const nextName = extractDocumentNameFromPath(savedPath)
    useDrawingStore.getState().markDocumentSaved(savedPath, nextName)
    recordSavedDoc(savedPath, nextName)
    await clearAutosaveDraft().catch(() => {})
    return true
  }, [canvasRef, recordSavedDoc])

  const handleSave = useCallback(async (): Promise<boolean> => {
    const canvas = canvasRef.current
    if (!canvas) return false
    canvas.applySelectionTransform()

    const { filePath, documentName } = useDrawingStore.getState()
    if (filePath && filePath.toLowerCase().endsWith('.ora')) {
      const bytes = await canvas.serializeOra()
      const wrote = await writeOraFile(filePath, bytes)
      if (wrote) {
        useDrawingStore.getState().markDocumentSaved(filePath)
        recordSavedDoc(filePath, documentName)
        await clearAutosaveDraft().catch(() => {})
        return true
      }
    }

    return handleSaveAs()
  }, [canvasRef, handleSaveAs, recordSavedDoc])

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
    openNewDocumentDialog()
  }, [openNewDocumentDialog])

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

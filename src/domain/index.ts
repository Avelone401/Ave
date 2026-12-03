export type { PanelConfig, PanelId, PanelMode } from './panel'
export { DEFAULT_PANELS, nextPanelMode } from './panel'
export type { WorkspaceSnapshot, WorkspaceState } from './workspace'
export type { RecentFile, RecentFileId } from './recentFile'
export type {
  StrokePoint,
  BrushKind,
  BrushConfig,
  BrushPreset,
  Stroke,
  StrokeOp,
  ClearPolygonOp,
  StampCutoutOp,
  TransformSelectionOp,
  SeparateLayerOp,
  CanvasOp,
  Tool,
} from './stroke'
export type {
  SelectionPoint,
  SelectionBounds,
  SelectionTransform,
  SelectionMode,
  CutoutPayload,
  SelectionState,
} from './selection'
export {
  DEFAULT_SELECTION_TRANSFORM,
  isIdentityTransform,
  simplifyPolygon,
  computePolygonBounds,
  createRectPolygon,
  pointInSelectionBounds,
} from './selection'
export {
  DEFAULT_BRUSH_PRESETS,
  DEFAULT_BRUSH_CONFIG,
  DEFAULT_ERASER_CONFIG,
  MIN_BRUSH_SIZE,
  MAX_BRUSH_SIZE,
  clampBrushSize,
  stepBrushSize,
} from './stroke'
export type { ViewTransform } from './view'
export type { HsvColor, Point2D, TriangleVertices } from './color'
export {
  DEFAULT_HSV_COLOR,
  FIXED_PALETTE_HEX,
  clampHsv,
  hsvToRgb,
  hsvToHex,
  hexToHsv,
  hueDegreesToAngleRad,
  getTriangleVertices,
  pointToSvInTriangle,
  svToPointInTriangle,
} from './color'
export type { BlendMode, Layer } from './layer'
export { createDefaultLayer } from './layer'

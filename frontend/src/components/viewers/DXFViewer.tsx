import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Stage, Layer, Line, Circle, Rect, Text as KonvaText, Arc } from 'react-konva';
import DxfParser from 'dxf-parser';
import { CalibrationManager } from '../../calibration/CalibrationManager';

interface DXFViewerProps {
  file: File;
  width?: number;
  height?: number;
}

interface DXFEntity {
  type: string;
  layer?: string;
  color?: number;
  vertices?: { x: number; y: number }[];
  position?: { x: number; y: number };
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  text?: string;
  height?: number;
  width?: number;
}

interface LayerInfo {
  name: string;
  visible: boolean;
  type: 'wall' | 'furniture' | 'dimension' | 'text' | 'other';
  color: string;
  strokeWidth: number;
  lineDash?: number[];
}

// MTEXT entities carry inline formatting codes like
// {\fArial|b0|i0|c0|p34;\C7;Actual text} rather than plain text.
// This strips the formatting codes down to readable content.
function cleanMTextContent(raw: string | undefined): string {
  if (!raw) return '';
  let text = raw;

  // Remove font/format group codes: {\fArial|b0|i0|c0|p34;...}
  text = text.replace(/\{\\f[^;]*;/g, '');
  // Remove color override codes: \C7; \C255;
  text = text.replace(/\\C\d+;/g, '');
  // Remove width/height/align/tracking codes: \W1.5; \H2; \A1; \T1;
  text = text.replace(/\\[WHAT]\d*\.?\d*;/g, '');
  // Remove stacking/fraction codes \S...;
  text = text.replace(/\\S[^;]*;/g, '');
  // Paragraph/newline markers
  text = text.replace(/\\P/g, '\n');
  // Non-breaking space marker
  text = text.replace(/\\~/g, ' ');
  // Remove any leftover brace grouping
  text = text.replace(/[{}]/g, '');
  // Remove any remaining "\X;" style control sequences (single-letter code + args + semicolon)
  text = text.replace(/\\[A-Za-z][^;\\]*;/g, '');
  // Unescape literal backslash-escaped braces/backslashes
  text = text.replace(/\\([{}\\])/g, '$1');

  return text.trim();
}

export default function DXFViewer({ file, width = 800, height = 600 }: DXFViewerProps) {
  const [entities, setEntities] = useState<DXFEntity[]>([]);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [showLayerPanel, setShowLayerPanel] = useState(true);

  // The canvas takes whatever the layer panel, toolbar and hint bar leave.
  const LAYER_PANEL = 240;
  const CHROME_HEIGHT = 84;
  const stageWidth = Math.max(240, width - (showLayerPanel ? LAYER_PANEL : 0));
  const stageHeight = Math.max(240, height - CHROME_HEIGHT);

  // DXF is Y-up; the screen is Y-down. The layer is drawn with scaleY = -scale,
  // so a world point (x, y) lands at (offset.x + x*scale, offset.y - y*scale).
  const fitTo = (list: DXFEntity[]) => {
    const bounds = calculateBounds(list);
    const padding = 40;
    const contentWidth = bounds.maxX - bounds.minX || 1;
    const contentHeight = bounds.maxY - bounds.minY || 1;
    const newScale = Math.min(
      (stageWidth - padding * 2) / contentWidth,
      (stageHeight - padding * 2) / contentHeight,
    );
    setScale(newScale);
    setOffset({
      x: (stageWidth - contentWidth * newScale) / 2 - bounds.minX * newScale,
      y: (stageHeight - contentHeight * newScale) / 2 + bounds.maxY * newScale,
    });
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerInfo[]>([]);
  const [calibrationState, setCalibrationState] = useState(() => ({ ...CalibrationManager.getState() }));
  const stageRef = useRef<any>(null);
  const handleCalibrationClick = useCallback((e: any) => {
    const state = CalibrationManager.getState();

    if (!state.scaleMode) return;

    const stage = e.target.getStage();
    if (!stage) return;

    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    // convert screen coords -> DXF world coords using current transform
    const point = {
      x: (pointer.x - offset.x) / scale,
      y: (offset.y - pointer.y) / scale,
    };

    CalibrationManager.addPoint({
      x: point.x,
      y: point.y,
      space: 'dxf',
    });

    e.cancelBubble = true;
  }, [offset, scale]);
  const [isDragging, setIsDragging] = useState(false);
  const [lastPos, setLastPos] = useState({ x: 0, y: 0 });

  useEffect(() => CalibrationManager.subscribe((nextState) => {
    setCalibrationState({ ...nextState });
  }), []);

  useEffect(() => {
    const loadDXF = async () => {
      try {
        setLoading(true);
        setError(null);

        const text = await file.text();
        const parser = new DxfParser();
        const dxf = parser.parseSync(text);

        if (!dxf || !dxf.entities) {
          throw new Error('Invalid DXF file or no entities found');
        }

        const entityList = dxf.entities as DXFEntity[];

        // Clean MTEXT/TEXT content of formatting codes up front so
        // every downstream consumer (render, search, export) sees
        // plain text instead of raw control sequences.
        const cleanedEntities = entityList.map(entity => {
          if ((entity.type === 'MTEXT' || entity.type === 'TEXT') && entity.text) {
            return { ...entity, text: cleanMTextContent(entity.text) };
          }
          return entity;
        });

        setEntities(cleanedEntities);

        // Extract and categorize layers
        const layerMap = extractLayers(cleanedEntities);
        setLayers(layerMap);

        fitTo(cleanedEntities);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load DXF file');
      } finally {
        setLoading(false);
      }
    };

    loadDXF();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const extractLayers = (entities: DXFEntity[]): LayerInfo[] => {
    const layerMap = new Map<string, { count: number; types: Set<string> }>();

    entities.forEach(entity => {
      const layerName = entity.layer || '0';
      if (!layerMap.has(layerName)) {
        layerMap.set(layerName, { count: 0, types: new Set() });
      }
      const info = layerMap.get(layerName)!;
      info.count++;
      info.types.add(entity.type);
    });

    return Array.from(layerMap.entries())
      .map(([name, info]) => {
        const layerType = categorizeLayer(name, info.types);
        return {
          name,
          visible: true,
          type: layerType,
          ...getLayerStyle(layerType),
        };
      })
      .sort((a, b) => {
        const typeOrder = { wall: 0, furniture: 1, dimension: 2, text: 3, other: 4 };
        return typeOrder[a.type] - typeOrder[b.type];
      });
  };

  const categorizeLayer = (name: string, types: Set<string>): LayerInfo['type'] => {
    const upperName = name.toUpperCase();

    // Wall-related layers — checked first since structural geometry
    // should never be dashed regardless of name overlaps below.
    if (
      upperName.includes('WALL') ||
      upperName.includes('WALLS') ||
      upperName.includes('STRUCT') ||
      upperName.includes('COLUMN') ||
      upperName.includes('GRID') ||
      upperName.includes('OUTLINE')
    ) {
      return 'wall';
    }

    // Furniture-related layers
    if (
      upperName.includes('FURNITURE') ||
      upperName.includes('FURN') ||
      upperName.includes('FIXTURE') ||
      upperName.includes('EQUIP') ||
      upperName.includes('APPLIANCE')
    ) {
      return 'furniture';
    }

    // Text-related layers — checked before "dimension" because layer
    // names like "DIMENSION_TEXT" or "NOTES" should render as solid
    // text, not get swept into the dashed dimension-line bucket.
    if (
      upperName.includes('TEXT') ||
      upperName.includes('ANNOT') ||
      upperName.includes('LABEL') ||
      upperName.includes('NOTE') ||
      upperName.includes('TITLE')
    ) {
      return 'text';
    }

    // Dimension-related layers (actual dimension/leader lines + hatching)
    if (
      upperName.includes('DIM') ||
      upperName.includes('DIMENSION') ||
      upperName.includes('HATCH') ||
      upperName.includes('PATTERN') ||
      upperName.includes('CENTERLINE') ||
      upperName.includes('CENTER_LINE')
    ) {
      return 'dimension';
    }

    // Check entity types for hints (only when name gives no clue)
    if (types.has('TEXT') || types.has('MTEXT')) {
      return 'text';
    }
    if (types.has('DIMENSION') || types.has('LEADER')) {
      return 'dimension';
    }

    return 'other';
  };

  const getLayerStyle = (type: LayerInfo['type']) => {
    switch (type) {
      case 'wall':
        return { color: '#000000', strokeWidth: 2.5, lineDash: undefined };
      case 'furniture':
        return { color: '#666666', strokeWidth: 1, lineDash: undefined };
      case 'dimension':
        return { color: '#0066cc', strokeWidth: 0.5, lineDash: [5, 3] };
      case 'text':
        return { color: '#333333', strokeWidth: 0.5, lineDash: undefined };
      default:
        return { color: '#444444', strokeWidth: 1, lineDash: undefined };
    }
  };

  const calculateBounds = (entities: DXFEntity[]) => {
    const xs: number[] = []
    const ys: number[] = []
    const add = (x: number, y: number) => {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        xs.push(x)
        ys.push(y)
      }
    }
    entities.forEach(entity => {
      entity.vertices?.forEach(v => add(v.x, v.y))
      if (entity.position) {
        if (entity.radius) {
          add(entity.position.x - entity.radius, entity.position.y - entity.radius)
          add(entity.position.x + entity.radius, entity.position.y + entity.radius)
        } else {
          add(entity.position.x, entity.position.y)
        }
      }
    })

    if (xs.length === 0) return { minX: 0, minY: 0, maxX: 100, maxY: 100 }

    // Trim the outer 1% on each side when there is enough geometry, so a few
    // stray points far from the plan don't decide the zoom level.
    const trimmed = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b)
      if (sorted.length < 50) return [sorted[0], sorted[sorted.length - 1]]
      const k = Math.floor(sorted.length * 0.01)
      return [sorted[k], sorted[sorted.length - 1 - k]]
    }
    const [minX, maxX] = trimmed(xs)
    const [minY, maxY] = trimmed(ys)
    return { minX, minY, maxX, maxY }
  };

  // NOTE: scale/offset are no longer applied per-shape. The Layer itself
  // carries x, y, scaleX, scaleY — every shape below is drawn in raw DXF
  // coordinate space and the Layer transform handles zoom + pan for the
  // entire drawing in one shared matrix. Only stroke widths and dash
  // patterns are divided by `scale` so they stay visually constant in
  // screen pixels regardless of zoom level.
  const renderEntity = (entity: DXFEntity, index: number) => {
    const layerName = entity.layer || '0';
    const layer = layers.find(l => l.name === layerName);

    // Skip if layer is hidden
    if (!layer || !layer.visible) {
      return null;
    }

    const color = layer.color;
    const strokeWidth = layer.strokeWidth / scale;
    const dash = layer.lineDash ? layer.lineDash.map(d => d / scale) : undefined;
    const commonProps = {
      key: index,
      stroke: color,
      strokeWidth,
      dash,
    };

    switch (entity.type) {
      case 'LINE':
        if (entity.vertices && entity.vertices.length >= 2) {
          return (
            <Line
              {...commonProps}
              points={[
                entity.vertices[0].x,
                entity.vertices[0].y,
                entity.vertices[1].x,
                entity.vertices[1].y,
              ]}
            />
          );
        }
        break;

      case 'LWPOLYLINE':
      case 'POLYLINE':
        if (entity.vertices && entity.vertices.length > 0) {
          const points = entity.vertices.flatMap(v => [v.x, v.y]);
          return (
            <Line
              {...commonProps}
              points={points}
              closed={entity.type === 'LWPOLYLINE'}
            />
          );
        }
        break;

      case 'CIRCLE':
        if (entity.position && entity.radius) {
          return (
            <Circle
              {...commonProps}
              x={entity.position.x}
              y={entity.position.y}
              radius={entity.radius}
            />
          );
        }
        break;

      case 'ARC':
        if (
          entity.position &&
          entity.radius &&
          entity.startAngle !== undefined &&
          entity.endAngle !== undefined
        ) {
          return (
            <Arc
              key={index}
              x={entity.position.x}
              y={entity.position.y}
              innerRadius={entity.radius}
              outerRadius={entity.radius}
              angle={entity.endAngle - entity.startAngle}
              rotation={entity.startAngle}
              stroke={color}
              strokeWidth={1 / scale}
            />
          );
        }
        break;

      case 'TEXT':
      case 'MTEXT':
        // entity.text was already cleaned of formatting codes on load.
        // Skip rendering empty strings (codes that stripped to nothing).
        if (entity.position && entity.text && entity.text.trim().length > 0) {
          return (
            <KonvaText
              key={index}
              x={entity.position.x}
              y={entity.position.y}
              text={entity.text}
              scaleY={-1}
              fontSize={entity.height || 1}
              fill={color}
            />
          );
        }
        break;

      default:
        return null;
    }
    return null;
  };

  const handleWheel = useCallback(
    (e: any) => {
      e.evt.preventDefault();

      const stage = e.target.getStage();
      if (!stage) return;

      const oldScale = scale;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const scaleBy = 1.1;
      const newScale = e.evt.deltaY > 0 ? scale / scaleBy : scale * scaleBy;

      // Allow a wide zoom range
      const clampedScale = Math.max(0.01, Math.min(newScale, 100));

      // Zoom toward the pointer position (keeps the point under the
      // cursor visually fixed while scale changes)
      const mousePointTo = {
        x: (pointer.x - offset.x) / oldScale,
        y: (offset.y - pointer.y) / oldScale,
      };

      const newOffset = {
        x: pointer.x - mousePointTo.x * clampedScale,
        y: pointer.y + mousePointTo.y * clampedScale,
      };

      setScale(clampedScale);
      setOffset(newOffset);
    },
    [scale, offset]
  );

  const handleMouseDown = useCallback((e: any) => {
    setIsDragging(true);
    setLastPos({
      x: e.evt.clientX,
      y: e.evt.clientY,
    });
  }, []);

  const handleMouseMove = useCallback(
    (e: any) => {
      if (!isDragging) return;

      const dx = e.evt.clientX - lastPos.x;
      const dy = e.evt.clientY - lastPos.y;

      setOffset(prev => ({
        x: prev.x + dx,
        y: prev.y + dy,
      }));

      setLastPos({
        x: e.evt.clientX,
        y: e.evt.clientY,
      });
    },
    [isDragging, lastPos]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const toggleLayer = (layerName: string) => {
    setLayers(prev =>
      prev.map(l => (l.name === layerName ? { ...l, visible: !l.visible } : l))
    );
  };

  const resetView = useCallback(() => {
    if (entities.length === 0) return;
    fitTo(entities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entities, stageWidth, stageHeight]);

  // Re-fit when the available space changes (window resize, layer panel toggled).
  useEffect(() => {
    if (entities.length > 0) fitTo(entities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageWidth, stageHeight]);

  const zoomBy = useCallback(
    (factor: number) => {
      // Zoom centered on the middle of the canvas (used by +/- buttons)
      const centerX = stageWidth / 2;
      const centerY = stageHeight / 2;
      const oldScale = scale;
      const newScale = Math.max(0.01, Math.min(scale * factor, 100));

      const mousePointTo = {
        x: (centerX - offset.x) / oldScale,
        y: (offset.y - centerY) / oldScale,
      };

      const newOffset = {
        x: centerX - mousePointTo.x * newScale,
        y: centerY + mousePointTo.y * newScale,
      };

      setScale(newScale);
      setOffset(newOffset);
    },
    [scale, offset, stageWidth, stageHeight]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-ink/10 bg-paper-2/60" style={{ width, height }}>
        <div className="studio-kicker">Reading drawing…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-ink/10 bg-paper-2/60 px-6 text-center" style={{ width, height }}>
        <div className="text-sm text-red-500">Couldn't read this DXF: {error}</div>
      </div>
    );
  }

  return (
    <div className="flex overflow-hidden rounded-xl border border-ink/10 bg-paper-2/70" style={{ width, height }}>
      {/* Layer Panel */}
      {showLayerPanel && (
        <div className="flex w-60 shrink-0 flex-col border-r border-ink/10 p-4">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="studio-kicker">Layers · {layers.length}</h3>
            <button
              onClick={() => setShowLayerPanel(false)}
              className="text-ink/50 hover:text-ink"
              aria-label="Hide layers"
            >
              ×
            </button>
          </div>
          <div className="space-y-2 flex-1 overflow-y-auto">
            {layers.map(layer => (
              <div key={layer.name} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={layer.visible}
                  onChange={() => toggleLayer(layer.name)}
                  className="rounded border-ink/30"
                />
                <div
                  className="w-4 h-4 rounded"
                  style={{
                    backgroundColor: layer.color,
                    border: layer.type === 'dimension' ? '1px dashed #0066cc' : 'none',
                  }}
                />
                <span className="flex-1 truncate text-sm text-ink/80">{layer.name}</span>
                <span className="text-[11px] capitalize text-ink/40">{layer.type}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2 border-t border-ink/10 pt-4">
            <button
              onClick={() => setLayers(prev => prev.map(l => ({ ...l, visible: true })))}
              className="h-8 flex-1 rounded-full border border-ink/15 text-xs text-ink/75 transition hover:border-accent hover:text-accent"
            >
              Show all
            </button>
            <button
              onClick={() => setLayers(prev => prev.map(l => ({ ...l, visible: false })))}
              className="h-8 flex-1 rounded-full border border-ink/15 text-xs text-ink/75 transition hover:border-accent hover:text-accent"
            >
              Hide all
            </button>
          </div>
        </div>
      )}

      {/* Main Viewer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 items-center justify-between border-b border-ink/10 px-3">
          <div className="flex items-center gap-2">
            {!showLayerPanel && (
              <button
                onClick={() => setShowLayerPanel(true)}
                className="h-8 rounded-full border border-ink/15 px-3 text-xs text-ink/80 transition hover:border-accent hover:text-accent"
              >
                Layers
              </button>
            )}
            <button
              onClick={resetView}
              className="h-8 rounded-full border border-ink/15 px-3 text-xs text-ink/80 transition hover:border-accent hover:text-accent"
            >
              Fit drawing
            </button>
            <button
              onClick={() => zoomBy(1.25)}
              className="h-8 rounded-full border border-ink/15 px-3 text-xs text-ink/80 transition hover:border-accent hover:text-accent"
              aria-label="Zoom in"
            >
              +
            </button>
            <button
              onClick={() => zoomBy(1 / 1.25)}
              className="h-8 rounded-full border border-ink/15 px-3 text-xs text-ink/80 transition hover:border-accent hover:text-accent"
              aria-label="Zoom out"
            >
              −
            </button>
          </div>
          <div className="flex items-center gap-4 text-xs tabular-nums text-ink/55">
            <span>{entities.length.toLocaleString()} entities</span>
          </div>
        </div>

        <Stage
          className="bg-white"
          ref={stageRef}
          width={stageWidth}
          height={stageHeight}
          onWheel={handleWheel}
          onMouseDown={(e) => {
            const state = CalibrationManager.getState();
            // If calibration mode is active, intercept clicks
            if (state.scaleMode) {
              handleCalibrationClick(e);
              return;
            }
            handleMouseDown(e);
          }}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          draggable={false}
        >
          <Layer x={offset.x} y={offset.y} scaleX={scale} scaleY={-scale}>
            {entities.map((entity, index) => renderEntity(entity, index))}
            {calibrationState.pointA && calibrationState.pointB && (
              <Line
                points={[
                  calibrationState.pointA.x,
                  calibrationState.pointA.y,
                  calibrationState.pointB.x,
                  calibrationState.pointB.y,
                ]}
                stroke="#2563eb"
                strokeWidth={3 / scale}
                dash={[8 / scale, 5 / scale]}
                listening={false}
              />
            )}
            {[calibrationState.pointA, calibrationState.pointB].filter(Boolean).map((point, index) => (
              <Circle
                key={`calibration-${index}`}
                x={point!.x}
                y={point!.y}
                radius={8 / scale}
                fill={index === 0 ? '#22c55e' : '#2563eb'}
                stroke="#ffffff"
                strokeWidth={2 / scale}
                listening={false}
              />
            ))}
          </Layer>
        </Stage>

        <div className="flex h-9 items-center gap-4 border-t border-ink/10 px-3 text-[11px] text-ink/45">
          <span>Scroll to zoom</span>
          <span>Drag to pan</span>
          <span>Toggle layers on the left</span>
        </div>
      </div>
    </div>
  );
}

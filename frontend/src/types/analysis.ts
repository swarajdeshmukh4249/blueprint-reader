export type AnalyzeBlueprintRoom = {
  name?: string
  area?: number
  unit?: string
  confidence?: number
  notes?: string
  /** How the room was found, e.g. dxf_polygon, vision_ai, ocr_inline */
  source?: string
}

export type AnalyzeBlueprintTotals = {
  total_area?: number
  unit?: string
  room_count?: number
  boq_total?: number
  cost_per_sqft?: number
}

export type AnalyzeBlueprintBoqItem = {
  sno?: string
  notes?: string
  item?: string
  quantity?: number
  unit?: string
  rate?: number
  amount?: number
  category?: string
}

export type AnalyzeBlueprintResponse = {
  rooms?: AnalyzeBlueprintRoom[]
  totals?: AnalyzeBlueprintTotals
  boq?: AnalyzeBlueprintBoqItem[]
  raw?: unknown
}


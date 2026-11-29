import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';


// pdfjs-dist needs its worker script available at a URL the browser can
// fetch. Importing it with Vite's `?url` suffix bundles the worker file
// and gives back a hashed, content-addressed URL — no manual /public
// copying needed (unlike web-ifc's wasm file).
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { CalibrationManager } from '../../calibration/CalibrationManager';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

interface PDFViewerProps {
  file?: File;
  width?: number;
  height?: number;
}

interface TextMatch {
  pageNumber: number;
  snippet: string;
}

const SIDEBAR = 224;
const TOOLBAR = 48;

export default function PDFViewer({ file, width = 800, height = 600 }: PDFViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<any>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [fitMode, setFitMode] = useState<'width' | 'page' | 'custom'>('page');
  const [rotation, setRotation] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TextMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [calibrationPoints, setCalibrationPoints] = useState<any[]>([]);

  // --- Load document when file changes ---
  useEffect(() => {
    if (!file) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const loadPDF = async () => {
      try {
        setLoading(true);
        setError(null);
        setSearchResults([]);
        setSearchQuery('');

        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) return;

        pdfDocRef.current = pdf;
        setNumPages(pdf.numPages);
        setCurrentPage(1);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load PDF file');
          setLoading(false);
        }
      }
    };

    loadPDF();

    return () => {
      cancelled = true;

      if (pdfDocRef.current) {
        (pdfDocRef.current as any)?.destroy?.();
        pdfDocRef.current?.cleanup?.();
      }

      pdfDocRef.current = null;
    };
  }, [file]);

  // --- Render current page whenever page/scale/rotation/fitMode changes ---
  const renderPage = useCallback(async () => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas) return;

    // Cancel any in-flight render before starting a new one — rapid
    // page/zoom changes otherwise queue up redundant renders that
    // fight over the same canvas.
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
    }

    try {
      const page = await pdf.getPage(currentPage);
      const baseViewport = page.getViewport({ scale: 1, rotation });

      const pageAreaWidth = width - SIDEBAR - 48;
      const pageAreaHeight = height - TOOLBAR - 48;
      let effectiveScale = scale;
      if (fitMode === 'width') {
        effectiveScale = pageAreaWidth / baseViewport.width;
      } else if (fitMode === 'page') {
        effectiveScale = Math.min(
          pageAreaWidth / baseViewport.width,
          pageAreaHeight / baseViewport.height
        );
      }

      const viewport = page.getViewport({ scale: effectiveScale, rotation });
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      const context = canvas.getContext('2d');
      if (!context) return;

      const renderTask = page.render({
        canvas,
        canvasContext: context,
        viewport,
      } as any);
      renderTaskRef.current = renderTask;
      await renderTask.promise;
      renderTaskRef.current = null;

      if (fitMode !== 'custom') {
        setScale(effectiveScale);
      }
    } catch (err: any) {
      // RenderingCancelledException is expected when we cancel an
      // in-flight render on rapid navigation — not a real error.
      if (err?.name !== 'RenderingCancelledException') {
        setError(err instanceof Error ? err.message : 'Failed to render page');
      }
    }
  }, [currentPage, scale, rotation, fitMode, width, height]);

  useEffect(() => {
    if (!loading && pdfDocRef.current) {
      renderPage();
    }
  }, [loading, renderPage]);

  const goToPage = useCallback(
    (page: number) => {
      const clamped = Math.max(1, Math.min(page, numPages));
      setCurrentPage(clamped);
    },
    [numPages]
  );

  const zoomIn = useCallback(() => {
    setFitMode('custom');
    setScale(prev => Math.min(prev * 1.25, 8));
  }, []);

  const zoomOut = useCallback(() => {
    setFitMode('custom');
    setScale(prev => Math.max(prev / 1.25, 0.1));
  }, []);

  const fitToWidth = useCallback(() => setFitMode('width'), []);
  const fitToPage = useCallback(() => setFitMode('page'), []);

  const rotate = useCallback(() => {
    setRotation(prev => (prev + 90) % 360);
  }, []);

  // --- Text search across all pages ---
  const runSearch = useCallback(async () => {
    const pdf = pdfDocRef.current;
    if (!pdf || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    const query = searchQuery.toLowerCase();
    const matches: TextMatch[] = [];

    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => ('str' in item ? item.str : ''))
          .join(' ');

        const lowerText = pageText.toLowerCase();
        const idx = lowerText.indexOf(query);
        if (idx !== -1) {
          const start = Math.max(0, idx - 30);
          const end = Math.min(pageText.length, idx + query.length + 30);
          const snippet = (start > 0 ? '…' : '') + pageText.slice(start, end).trim() + '…';
          matches.push({ pageNumber: i, snippet });
        }
      }
    } catch (err) {
      // Search failure shouldn't block the viewer — surface nothing
      // found rather than throwing.
    }

    setSearchResults(matches);
    setSearching(false);
  }, [searchQuery]);

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') runSearch();
    },
    [runSearch]
  );

  const handleCalibrationClick = useCallback((event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!CalibrationManager.getState().scaleMode) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    CalibrationManager.addPoint({
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
      space: 'pdf',
    });
  }, []);

  useEffect(() => CalibrationManager.subscribe((nextState) => {
    setCalibrationPoints([nextState.pointA, nextState.pointB].filter(Boolean));
  }), []);

  if (!file) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-ink/10 bg-paper-2/60 text-sm text-ink/50"
        style={{ width, height }}
      >
        No PDF file loaded
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-ink/10 bg-paper-2/60 px-4 text-center text-sm text-red-500"
        style={{ width, height }}
      >
        Error: {error}
      </div>
    );
  }

  return (
    <div className="flex overflow-hidden rounded-xl border border-ink/10 bg-paper-2/70" style={{ width, height }}>
      {/* Search sidebar */}
      <div className="flex w-56 shrink-0 flex-col border-r border-ink/10 p-3">
        <p className="studio-kicker mb-2 !text-[10px]">Find in document</p>
        <div className="mb-3 flex gap-1">
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Room, note, dimension…"
            className="h-8 min-w-0 flex-1 rounded-full border border-ink/15 bg-transparent px-3 text-sm text-ink placeholder:text-ink/35 focus:border-accent focus:outline-none"
          />
          <button
            onClick={runSearch}
            className="h-8 rounded-full border border-ink/15 px-3 text-xs text-ink/75 transition hover:border-accent hover:text-accent"
          >
            Go
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          {searching && <div className="text-xs text-ink/45">Searching…</div>}
          {!searching && searchQuery && searchResults.length === 0 && (
            <div className="text-xs text-ink/45">No matches found</div>
          )}
          {searchResults.map((result, i) => (
            <button
              key={i}
              onClick={() => goToPage(result.pageNumber)}
              className="w-full rounded-lg border border-ink/10 p-2 text-left text-xs transition hover:border-accent"
            >
              <div className="mb-0.5 font-medium text-ink/80">Page {result.pageNumber}</div>
              <div className="line-clamp-2 text-ink/55">{result.snippet}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Main viewer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 flex-wrap items-center justify-between gap-2 border-b border-ink/10 px-3">
          <div className="flex items-center gap-1">
            <button
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="h-8 min-w-8 rounded-full border border-ink/15 px-2.5 text-xs text-ink/80 transition hover:border-accent hover:text-accent disabled:opacity-35"
            >
              ‹
            </button>
            <span className="px-2 text-xs text-ink/60">
              Page{' '}
              <input
                type="number"
                value={currentPage}
                min={1}
                max={numPages}
                onChange={e => goToPage(parseInt(e.target.value) || 1)}
                className="h-7 w-10 rounded-md border border-ink/15 bg-transparent px-1 text-center text-ink"
              />{' '}
              of {numPages}
            </span>
            <button
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
              className="h-8 min-w-8 rounded-full border border-ink/15 px-2.5 text-xs text-ink/80 transition hover:border-accent hover:text-accent disabled:opacity-35"
            >
              ›
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button onClick={zoomOut} className="h-8 min-w-8 rounded-full border border-ink/15 px-2.5 text-xs text-ink/80 transition hover:border-accent hover:text-accent disabled:opacity-35">
              −
            </button>
            <span className="w-12 text-center text-xs tabular-nums text-ink/60">
              {(scale * 100).toFixed(0)}%
            </span>
            <button onClick={zoomIn} className="h-8 min-w-8 rounded-full border border-ink/15 px-2.5 text-xs text-ink/80 transition hover:border-accent hover:text-accent disabled:opacity-35">
              +
            </button>
            <button
              onClick={fitToWidth}
              className={`h-8 rounded-full border px-3 text-xs transition ${
                fitMode === 'width' ? 'border-accent text-accent' : 'border-ink/15 text-ink/80 hover:border-accent'
              }`}
            >
              Fit width
            </button>
            <button
              onClick={fitToPage}
              className={`h-8 rounded-full border px-3 text-xs transition ${
                fitMode === 'page' ? 'border-accent text-accent' : 'border-ink/15 text-ink/80 hover:border-accent'
              }`}
            >
              Fit page
            </button>
            <button onClick={rotate} className="h-8 min-w-8 rounded-full border border-ink/15 px-2.5 text-xs text-ink/80 transition hover:border-accent hover:text-accent disabled:opacity-35">
              ⟳
            </button>
          </div>
        </div>

        <div
          className="flex flex-1 items-center justify-center overflow-auto bg-ink/[0.04] p-6"
          style={{ height: height - TOOLBAR }}
        >
          {loading ? (
            <div className="studio-kicker">Opening PDF…</div>
          ) : (
            <div className="relative inline-block">
              <canvas
                ref={canvasRef}
                onClick={handleCalibrationClick}
                className="block cursor-crosshair bg-white shadow-[0_18px_50px_-24px_rgba(0,0,0,0.45)]"
              />
              {calibrationPoints.length > 0 && (
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox={`0 0 ${canvasRef.current?.width || 1} ${canvasRef.current?.height || 1}`}
                  preserveAspectRatio="none"
                  aria-label="Selected calibration distance"
                >
                  {calibrationPoints.length === 2 && (
                    <line
                      x1={calibrationPoints[0].x}
                      y1={calibrationPoints[0].y}
                      x2={calibrationPoints[1].x}
                      y2={calibrationPoints[1].y}
                      stroke="#2563eb"
                      strokeWidth={(canvasRef.current?.width || 500) / 160}
                      strokeDasharray="8 5"
                    />
                  )}
                  {calibrationPoints.map((point, index) => (
                    <circle
                      key={`${point.x}-${point.y}-${index}`}
                      cx={point.x}
                      cy={point.y}
                      r={(canvasRef.current?.width || 500) / 80}
                      fill={index === 0 ? '#22c55e' : '#2563eb'}
                      stroke="white"
                      strokeWidth="3"
                    />
                  ))}
                </svg>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

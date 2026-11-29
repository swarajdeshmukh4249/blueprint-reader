import React, { useState, useEffect } from 'react';
import { ArrowLeft, Box, Circle, FileText, RefreshCw, Upload } from 'lucide-react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import DXFViewer from '@/components/viewers/DXFViewer';
import IFCViewer from '@/components/viewers/IFCViewer';
import PDFViewer from '@/components/viewers/PDFViewer';
import { API_BASE_URL } from '@/lib/api';
import PageHeader from '@/components/studio/PageHeader';
import { useFillSize } from '@/hooks/useFillSize';
import Glass3DCard from '@/components/Glass3DCard';
type FileType = 'dxf' | 'ifc' | 'pdf' | null;
type OpenType = Exclude<FileType, null>;

const TYPE_LABEL: Record<OpenType, string> = { dxf: 'DXF drawing', ifc: 'IFC model', pdf: 'PDF document' };
const TYPE_HINT: Record<OpenType, string> = {
  dxf: 'Toggle layers, scroll to zoom, drag to pan',
  ifc: 'Orbit, zoom and inspect the building model',
  pdf: 'Search text, change pages, fit to page or width',
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The viewer, sized to fill the width and the rest of the window. */
function FileStage({ file, fileType }: { file: File; fileType: OpenType }) {
  const [ref, size] = useFillSize<HTMLDivElement>({ minHeight: 560, bottomGap: 32 });
  const ready = size.width > 0;
  return (
    <div ref={ref} className="w-full">
      {ready && fileType === 'dxf' && <DXFViewer file={file} width={size.width} height={size.height} />}
      {ready && fileType === 'ifc' && <IFCViewer file={file} width={size.width} height={size.height} />}
      {ready && fileType === 'pdf' && <PDFViewer file={file} width={size.width} height={size.height} />}
    </div>
  );
}

export default function Viewer() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const jobId = searchParams.get('job_id');

  const [file, setFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState<FileType>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* =====================================================
     DRAG & DROP
  ===================================================== */

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();

    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  /* =====================================================
     FILE PROCESSING
  ===================================================== */

  const processFile = (uploadedFile: File) => {
    const extension = uploadedFile.name
      .split('.')
      .pop()
      ?.toLowerCase();

    if (extension === 'dxf') {
      setFileType('dxf');
      setFile(uploadedFile);
    } else if (extension === 'ifc') {
      setFileType('ifc');
      setFile(uploadedFile);
    } else if (extension === 'pdf') {
      setFileType('pdf');
      setFile(uploadedFile);
    } else {
      alert(
        'Unsupported file format. Please upload a DXF, IFC, or PDF file.'
      );
    }
  };

  /* =====================================================
     RESET
  ===================================================== */

  const handleReset = () => {
    setFile(null);
    setFileType(null);
    setError(null);
  };

  /* =====================================================
     FETCH FILE USING JOB ID
  ===================================================== */

  useEffect(() => {
    const fetchFileByJobId = async () => {
      if (!jobId) return;

      setLoading(true);
      setError(null);

      try {
        const token =
          await (window as any).Clerk?.session?.getToken();

        const response = await fetch(
          `${API_BASE_URL}/blueprint-files/${jobId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) {
          throw new Error('Failed to fetch file');
        }

        const fileData = await response.json();

        if (!fileData.file_path) {
          throw new Error('File path not found');
        }

        const fileResponse = await fetch(fileData.file_path);

        if (!fileResponse.ok) {
          throw new Error('Failed to download file');
        }

        const blob = await fileResponse.blob();

        const filename =
          fileData.filename || 'blueprint';

        const downloadedFile = new File(
          [blob],
          filename,
          {
            type: blob.type,
          }
        );

        processFile(downloadedFile);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load file'
        );
      } finally {
        setLoading(false);
      }
    };

    fetchFileByJobId();
  }, [jobId]);

  /* =====================================================
     LOADING / ERROR (opening a file from an analysis)
  ===================================================== */

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-7xl items-center justify-center px-4">
        <p className="studio-kicker">Opening file…</p>
      </div>
    );
  }

  if (error && jobId) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="studio-panel p-10 text-center">
          <p className="font-display text-2xl uppercase">Couldn't open this file</p>
          <p className="mt-2 text-sm text-ink/60">{error}</p>
          <button onClick={() => navigate(`/results/${jobId}`)} className="studio-btn studio-btn--ghost mt-6">
            Back to analysis
          </button>
        </div>
      </div>
    );
  }

  /* =====================================================
     FILE OPEN
  ===================================================== */

  if (file && fileType) {
    return (
      <div className="mx-auto max-w-[1700px] px-4 py-8 sm:px-6 lg:px-10">
        <PageHeader
          kicker={`File viewer · ${TYPE_LABEL[fileType]}`}
          title={file.name}
          keepCase
          description={
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span>{formatBytes(file.size)}</span>
              <span>{TYPE_HINT[fileType]}</span>
              {!jobId && <span>Opened on this device, not uploaded</span>}
            </span>
          }
          actions={
            <>
              {jobId && (
                <button onClick={() => navigate(`/results/${jobId}`)} className="studio-btn studio-btn--ghost">
                  <ArrowLeft className="h-4 w-4" /> Back to analysis
                </button>
              )}
              <button onClick={handleReset} className="studio-btn studio-btn--ghost">
                <RefreshCw className="h-4 w-4" /> Open another file
              </button>
              <button onClick={() => navigate('/upload')} className="studio-btn studio-btn--primary">
                Analyze this drawing
              </button>
            </>
          }
        />
        <FileStage file={file} fileType={fileType} />
      </div>
    );
  }

  /* =====================================================
     DEFAULT UPLOAD PAGE
  ===================================================== */

  return (
    <div className="
      relative
      min-h-screen
      overflow-hidden
      text-ink
    ">

      {/* =================================================
          GLOBAL BACKGROUND
      ================================================= */}

      


      {/* =================================================
          ENTIRE PAGE TRANSPARENT
      ================================================= */}

      <main className="
        relative
        z-10
        min-h-screen
        bg-transparent
        p-8
      ">

        <div className="max-w-4xl mx-auto">

          {/* =================================================
              TITLE
          ================================================= */}

          <div className="
            text-center
            mb-10
          ">

            <p className="studio-kicker">Tools</p>
            <h1 className="mt-3 mb-2 font-display text-[clamp(28px,3.2vw,42px)] uppercase leading-tight">
              File viewer
            </h1>

            <p className="
              text-ink/55
            ">
              Upload DXF, IFC, or PDF files to view them
            </p>

          </div>

          {/* =================================================
              UPLOAD AREA
          ================================================= */}

          <div
            className={`
              rounded-2xl
              p-12
              text-center

              border-2
              border-dashed

              backdrop-blur-[2px]

              transition-all

              ${
                dragActive
                  ? `
                    border-accent
                    bg-accent/[0.06]
                  `
                  : `
                    border-white/15
                    bg-white/[0.012]
                    hover:bg-white/[0.025]
                  `
              }
            `}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >

            <Upload
              className="
                mx-auto
                h-16
                w-16
                text-ink/35
                mb-5
              "
            />

            <p className="
              text-lg
              text-ink/60
              mb-5
            ">
              Drag and drop a file here,
              or click to select
            </p>

            <input
              type="file"
              onChange={handleChange}
              accept=".dxf,.ifc,.pdf"
              className="hidden"
              id="file-upload"
            />

            <label
              htmlFor="file-upload"
              className="
                inline-block
                px-6
                py-3
                rounded-lg

                bg-accent
                text-paper

                hover:opacity-80

                cursor-pointer

                transition-opacity
              "
            >
              Select File
            </label>

            <p className="
              text-sm
              text-ink/40
              mt-5
            ">
              Supported formats:
              DXF, IFC, PDF
            </p>

                    </div>
          {/* =================================================
              FEATURE CARDS
          ================================================= */}

          <div
            className="
              mt-12
              grid
              grid-cols-1
              md:grid-cols-3
              gap-6
              [perspective:1200px]
            "
          >

            {/* DXF */}
            <Glass3DCard>
              <div className="p-6">

                <div className="flex items-center mb-4">

                  <div
                    className="
                      p-3
                      bg-accent/[0.06]
                      rounded-xl
                      mr-4
                      border border-accent/10
                      transition-all
                      duration-300
                      group-hover:scale-110
                      group-hover:-translate-y-1
                      group-hover:shadow-[0_10px_25px_rgba(0,0,0,0.15)]
                    "
                    style={{
                      transform: 'translateZ(35px)',
                    }}
                  >
                    <FileText className="h-8 w-8 text-accent" />
                  </div>

                  <div>
                    <h3 className="font-semibold text-lg">
                      DXF Viewer
                    </h3>

                    <p className="text-sm text-ink/50">
                      CAD drawings
                    </p>
                  </div>

                </div>

                <p className="text-sm text-ink/55 leading-relaxed">
                  View and interact with DXF
                  (Drawing Exchange Format)
                  files. Supports zoom, pan,
                  and layer visualization.
                </p>

              </div>
            </Glass3DCard>


            {/* IFC */}
            <Glass3DCard>
              <div className="p-6">

                <div className="flex items-center mb-4">

                  <div
                    className="
                      p-3
                      bg-accent/[0.06]
                      rounded-xl
                      mr-4
                      border border-accent/10
                      transition-all
                      duration-300
                      group-hover:scale-110
                      group-hover:-translate-y-1
                      group-hover:shadow-[0_10px_25px_rgba(0,0,0,0.15)]
                    "
                    style={{
                      transform: 'translateZ(35px)',
                    }}
                  >
                    <Box className="h-8 w-8 text-accent" />
                  </div>

                  <div>
                    <h3 className="font-semibold text-lg">
                      IFC Viewer
                    </h3>

                    <p className="text-sm text-ink/50">
                      BIM models
                    </p>
                  </div>

                </div>

                <p className="text-sm text-ink/55 leading-relaxed">
                  Explore IFC (Industry Foundation
                  Classes) BIM models in 3D.
                  Rotate, zoom, and inspect
                  building information models.
                </p>

              </div>
            </Glass3DCard>


            {/* PDF */}
            <Glass3DCard>
              <div className="p-6">

                <div className="flex items-center mb-4">

                  <div
                    className="
                      p-3
                      bg-accent/[0.06]
                      rounded-xl
                      mr-4
                      border border-accent/10
                      transition-all
                      duration-300
                      group-hover:scale-110
                      group-hover:-translate-y-1
                      group-hover:shadow-[0_10px_25px_rgba(0,0,0,0.15)]
                    "
                    style={{
                      transform: 'translateZ(35px)',
                    }}
                  >
                    <Circle className="h-8 w-8 text-accent" />
                  </div>

                  <div>
                    <h3 className="font-semibold text-lg">
                      PDF Viewer
                    </h3>

                    <p className="text-sm text-ink/50">
                      Documents
                    </p>
                  </div>

                </div>

                <p className="text-sm text-ink/55 leading-relaxed">
                  View PDF documents with page
                  navigation and zoom controls.
                  Perfect for specifications
                  and documentation.
                </p>

              </div>
            </Glass3DCard>

          </div>

        </div>
      </main>
    </div>
  );
}
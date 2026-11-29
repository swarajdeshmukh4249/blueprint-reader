import React, { useState } from 'react'
import PageHeader from '@/components/studio/PageHeader'
import { useFillSize } from '@/hooks/useFillSize'
import Glass3DCard from '@/components/Glass3DCard'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  RefreshCw,
  Upload,
  FileText,
  Box,
  Circle
} from 'lucide-react'
import DXFViewer from '@/components/viewers/DXFViewer'
import IFCViewer from '@/components/viewers/IFCViewer'
import PDFViewer from '@/components/viewers/PDFViewer'
import ScaleCalibrationPanel from '@/components/ScaleCalibration/ScaleCalibrationPanel'
import { useNavigationStore } from '@/stores/useNavigationStore'

type FileType = 'dxf' | 'ifc' | 'pdf' | 'image' | null
type ViewerType = Exclude<FileType, null | 'image'>

const TYPE_LABEL: Record<Exclude<FileType, null>, string> = {
  dxf: 'DXF drawing',
  ifc: 'IFC model',
  pdf: 'PDF document',
  image: 'Image',
}

/** DXF/PDF/IFC viewer sized to the space left of the step guide; points are picked inside it. */
function CalibrationStage({ file, fileType }: { file: File; fileType: ViewerType }) {
  const [ref, size] = useFillSize<HTMLDivElement>({ minHeight: 560, bottomGap: 32 })
  const ready = size.width > 0
  return (
    <div ref={ref} className="min-w-0">
      {ready && fileType === 'dxf' && <DXFViewer file={file} width={size.width} height={size.height} />}
      {ready && fileType === 'ifc' && <IFCViewer file={file} width={size.width} height={size.height} />}
      {ready && fileType === 'pdf' && <PDFViewer file={file} width={size.width} height={size.height} />}
    </div>
  )
}

export default function ScaleCalibrationPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { currentAnalysis } = useNavigationStore()

  const [file, setFile] = useState<File | null>(null)
  const [fileType, setFileType] = useState<FileType>(null)
  const [dragActive, setDragActive] = useState(false)
  const [imageSrc, setImageSrc] = useState<string | null>(null)

  const contextFileId =
    searchParams.get('file') || currentAnalysis?.fileId

  const contextProjectId =
    searchParams.get('project') || currentAnalysis?.projectId

  const backToResults = contextFileId
    ? `/results/${contextFileId}`
    : currentAnalysis?.originPath || '/upload'

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()

    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()

    setDragActive(false)

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0])
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault()

    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0])
    }
  }

  const processFile = (uploadedFile: File) => {
    const extension = uploadedFile.name
      .split('.')
      .pop()
      ?.toLowerCase()

    if (extension === 'dxf') {
      setFileType('dxf')
      setFile(uploadedFile)
    } else if (extension === 'ifc') {
      setFileType('ifc')
      setFile(uploadedFile)
    } else if (extension === 'pdf') {
      setFileType('pdf')
      setFile(uploadedFile)

      const url = URL.createObjectURL(uploadedFile)
      setImageSrc(url)
    } else if (
      extension === 'png' ||
      extension === 'jpg' ||
      extension === 'jpeg'
    ) {
      setFileType('image')
      setFile(uploadedFile)

      const url = URL.createObjectURL(uploadedFile)
      setImageSrc(url)

    } else {
      alert(
        'Unsupported file format. Please upload a DXF, IFC, PDF, or image file.'
      )
    }
  }

  const handleReset = () => {
    setFile(null)
    setFileType(null)
    setImageSrc(null)
  }

  const handleScaleCalibrated = (calibration: {
    scale_factor: number
    unit: string
  }) => {
  }

  /*
  ============================================================
  WORKSPACE (after upload): the drawing and the step guide side by side
  ============================================================
  */

  if (file && fileType) {
    const isImage = fileType === 'image'

    return (
      <div className="mx-auto max-w-[1700px] px-4 py-8 sm:px-6 lg:px-10">
        <PageHeader
          kicker={`Scale calibration · ${TYPE_LABEL[fileType]}`}
          title={file.name}
          keepCase
          description="Measure one dimension you know. Every quantity taken from this drawing then uses that scale."
          actions={
            <>
              {contextFileId && (
                <button onClick={() => navigate(backToResults)} className="studio-btn studio-btn--ghost">
                  <ArrowLeft className="h-4 w-4" /> Back to results
                </button>
              )}
              <button onClick={handleReset} className="studio-btn studio-btn--ghost">
                <RefreshCw className="h-4 w-4" /> Use another file
              </button>
            </>
          }
        />

        {isImage ? (
          <ScaleCalibrationPanel imageUrl={imageSrc ?? undefined} onScaleApplied={handleScaleCalibrated} />
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <CalibrationStage file={file} fileType={fileType} />
            <ScaleCalibrationPanel hidePreview onScaleApplied={handleScaleCalibrated} />
          </div>
        )}
      </div>
    )
  }

  /*
  ============================================================
  UPLOAD / EMPTY STATE
  ============================================================
  */

  return (
    <div className="relative min-h-screen overflow-hidden bg-transparent">

      {/* BACKGROUND DESIGN */}
      


      {/* FOREGROUND */}
      <div className="relative z-10 min-h-screen p-8">

        <div className="max-w-4xl mx-auto">

          {/* BREADCRUMB */}
          <div
            className="
              flex items-center gap-2
              text-sm text-ink/55
              mb-6
            "
          >

            <button
              onClick={() => navigate('/dashboard')}
              className="hover:text-ink transition"
            >
              Dashboard
            </button>

            <span>/</span>

            <button
              onClick={() =>
                navigate(
                  contextProjectId
                    ? `/upload?project=${contextProjectId}`
                    : '/upload'
                )
              }
              className="hover:text-ink transition"
            >
              Upload
            </button>

            {contextFileId && (
              <>
                <span>/</span>

                <button
                  onClick={() => navigate(backToResults)}
                  className="hover:text-ink transition"
                >
                  Results
                </button>
              </>
            )}

            <span>/</span>

            <span className="text-ink font-medium">
              Scale Calibration
            </span>

          </div>

          {/* BACK BUTTON */}
          <div className="mb-6">

            <button
              onClick={() => navigate(backToResults)}
              className="
                px-4 py-2
                bg-transparent
                border border-ink/20
                text-ink
                rounded-lg
                hover:bg-ink/5
                transition
              "
            >
              ← Back
            </button>

          </div>

          {/* HEADING */}
          <div className="text-center mb-8">

            <p className="studio-kicker">Tools</p>
            <h1 className="mt-3 mb-2 font-display text-[clamp(28px,3.2vw,42px)] uppercase leading-tight text-ink">
              Scale calibration
            </h1>

            <p className="text-ink/60">
              Upload a blueprint or image to calibrate its scale
            </p>

          </div>

          {/* UPLOAD BOX */}
          <div
            className={`
              border-2
              border-dashed
              rounded-2xl
              p-12
              text-center
              transition-all
              backdrop-blur-[1px]

              ${
                dragActive
                  ? 'border-accent bg-accent/5'
                  : 'border-ink/20 bg-transparent hover:bg-ink/5'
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
                text-ink/40
                mb-4
              "
            />

            <p className="text-lg text-ink/65 mb-4">
              Drag and drop a file here, or click to select
            </p>

            <input
              type="file"
              onChange={handleChange}
              accept=".dxf,.ifc,.pdf,.png,.jpg,.jpeg"
              className="hidden"
              id="file-upload"
            />

            <label
              htmlFor="file-upload"
              className="
                inline-block
                px-6 py-3
                bg-accent
                text-paper
                rounded-lg
                hover:opacity-80
                cursor-pointer
                transition
              "
            >
              Select File
            </label>

            <p className="text-sm text-ink/50 mt-4">
              Supported formats: DXF, IFC, PDF, PNG, JPG, JPEG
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

  {/* =================================================
      PDF CALIBRATION
  ================================================= */}

  <Glass3DCard>

    <div className="p-6">

      <div className="flex items-center mb-4">

        {/* 3D ICON */}
        <div
          className="
            p-3
            bg-accent/[0.04]
            border border-accent/20
            rounded-xl
            mr-4

            transition-all
            duration-500
            ease-out

            group-hover:scale-110
            group-hover:-translate-y-1
            group-hover:rotate-3

            group-hover:shadow-[0_12px_30px_rgba(37,99,235,0.15)]
          "
          style={{
            transform: 'translateZ(35px)',
          }}
        >
          <FileText
            className="
              h-8
              w-8
              text-accent
              transition-transform
              duration-500
              group-hover:scale-110
            "
          />
        </div>

        <div>

          <h3 className="font-semibold text-lg text-ink">
            PDF Calibration
          </h3>

          <p className="text-sm text-ink/55">
            Documents
          </p>

        </div>

      </div>

      <p className="
        text-sm
        text-ink/55
        leading-relaxed
      ">
        Calibrate scale from PDF blueprints
        with point selection and distance
        measurement.
      </p>

    </div>

  </Glass3DCard>


  {/* =================================================
      IMAGE CALIBRATION
  ================================================= */}

  <Glass3DCard>

    <div className="p-6">

      <div className="flex items-center mb-4">

        {/* 3D ICON */}
        <div
          className="
            p-3
            bg-accent/[0.04]
            border border-accent/20
            rounded-xl
            mr-4

            transition-all
            duration-500
            ease-out

            group-hover:scale-110
            group-hover:-translate-y-1
            group-hover:rotate-3

            group-hover:shadow-[0_12px_30px_rgba(34,197,94,0.15)]
          "
          style={{
            transform: 'translateZ(35px)',
          }}
        >
          <Circle
            className="
              h-8
              w-8
              text-accent

              transition-transform
              duration-500

              group-hover:scale-110
            "
          />
        </div>

        <div>

          <h3 className="font-semibold text-lg text-ink">
            Image Calibration
          </h3>

          <p className="text-sm text-ink/55">
            Blueprints
          </p>

        </div>

      </div>

      <p className="
        text-sm
        text-ink/55
        leading-relaxed
      ">
        Upload blueprint images (PNG, JPG)
        for precise scale calibration and
        measurement.
      </p>

    </div>

  </Glass3DCard>


  {/* =================================================
      CAD SUPPORT
  ================================================= */}

  <Glass3DCard>

    <div className="p-6">

      <div className="flex items-center mb-4">

        {/* 3D ICON */}
        <div
          className="
            p-3
            bg-accent/[0.04]
            border border-accent/20
            rounded-xl
            mr-4

            transition-all
            duration-500
            ease-out

            group-hover:scale-110
            group-hover:-translate-y-1
            group-hover:rotate-3

            group-hover:shadow-[0_12px_30px_rgba(168,85,247,0.15)]
          "
          style={{
            transform: 'translateZ(35px)',
          }}
        >
          <Box
            className="
              h-8
              w-8
              text-accent

              transition-transform
              duration-500

              group-hover:scale-110
            "
          />
        </div>

        <div>

          <h3 className="font-semibold text-lg text-ink">
            CAD Support
          </h3>

          <p className="text-sm text-ink/55">
            DXF/IFC
          </p>

        </div>

      </div>

      <p className="
        text-sm
        text-ink/55
        leading-relaxed
      ">
        View DXF and IFC files. Calibration
        coming soon for CAD formats.
      </p>

    </div>

  </Glass3DCard>

</div>
      </div>
    </div>
    </div>
  )
}
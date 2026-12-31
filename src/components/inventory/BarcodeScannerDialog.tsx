import { useEffect, useRef, useState } from 'react'
import { Camera, Keyboard, ScanLine, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike
  }
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onScan,
  title = 'Scan Barcode',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onScan: (code: string) => void
  title?: string
}) {
  const [manual, setManual] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraActive(false)
  }

  useEffect(() => {
    if (!open) stopCamera()
    return () => stopCamera()
  }, [open])

  const startCamera = async () => {
    setCameraError(null)
    if (!window.BarcodeDetector) {
      setCameraError(
        'Camera barcode detection is not supported in this browser. Use a USB barcode scanner or type the barcode/SKU below.',
      )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      setCameraActive(true)

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a'],
      })

      const tick = async () => {
        if (!videoRef.current || !streamRef.current) return
        try {
          const results = await detector.detect(videoRef.current)
          if (results.length > 0 && results[0].rawValue) {
            const found = results[0].rawValue.trim()
            stopCamera()
            onScan(found)
            onOpenChange(false)
            return
          }
        } catch {
          // keep scanning
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch (err) {
      setCameraError((err as Error).message || 'Could not access camera.')
      stopCamera()
    }
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const code = manual.trim()
    if (!code) return
    onScan(code)
    setManual('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-primary" /> {title}
          </DialogTitle>
          <DialogDescription>
            Scan with a USB barcode scanner, use your device camera, or type the barcode / SKU.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleManualSubmit} className="space-y-3">
          <div className="flex gap-2">
            <Input
              autoFocus
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Barcode or SKU (press Enter)"
              aria-label="Barcode or SKU"
            />
            <Button type="submit">
              <Keyboard className="h-4 w-4" /> Find
            </Button>
          </div>
        </form>

        <div className="space-y-3 border-t border-border pt-4">
          {!cameraActive ? (
            <Button type="button" variant="outline" className="w-full" onClick={startCamera}>
              <Camera className="h-4 w-4" /> Start Camera Scanner
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-lg border border-border bg-black">
                <video ref={videoRef} className="h-56 w-full object-cover" muted playsInline />
                <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-teal-400 shadow" />
              </div>
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={stopCamera}>
                <X className="h-4 w-4" /> Stop Camera
              </Button>
            </div>
          )}

          {cameraError && (
            <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              {cameraError}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

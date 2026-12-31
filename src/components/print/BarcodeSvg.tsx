import { useEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

export function BarcodeSvg({
  value,
  height = 42,
  width = 1.6,
  displayValue = true,
  fontSize = 11,
  className,
}: {
  value: string
  height?: number
  width?: number
  displayValue?: boolean
  fontSize?: number
  className?: string
}) {
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (!svgRef.current || !value) return
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        height,
        width,
        displayValue,
        fontSize,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
      })
    } catch {
      // Fallback: ignore invalid barcode character set errors
    }
  }, [value, height, width, displayValue, fontSize])

  if (!value) return null
  return <svg ref={svgRef} className={className} role="img" aria-label={`Barcode ${value}`} />
}

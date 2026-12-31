import type { MeasurementUnit } from './types'

const CM_PER_INCH = 2.54

export function inchesToCm(inches: number): number {
  return Math.round(inches * CM_PER_INCH * 10) / 10
}

export function cmToInches(cm: number): number {
  return Math.round((cm / CM_PER_INCH) * 100) / 100
}

export function convertFromInches(valueIn: number, unit: MeasurementUnit): number {
  return unit === 'cm' ? inchesToCm(valueIn) : Math.round(valueIn * 100) / 100
}

export function convertToInches(value: number, unit: MeasurementUnit): number {
  return unit === 'cm' ? cmToInches(value) : Math.round(value * 100) / 100
}

export function formatMeasurement(valueIn: number, unit: MeasurementUnit): string {
  if (!Number.isFinite(valueIn)) return '—'
  const v = convertFromInches(valueIn, unit)
  const formatted = Number.isInteger(v) ? String(v) : v.toFixed(unit === 'cm' ? 1 : 2).replace(/0+$/, '').replace(/\.$/, '')
  return `${formatted} ${unit}`
}

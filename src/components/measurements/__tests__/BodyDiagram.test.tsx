import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BodyDiagram } from '@/components/measurements/BodyDiagram'

describe('BodyDiagram', () => {
  it('highlights the active measurement region label', () => {
    render(<BodyDiagram diagramKey="upper_male" activeRegion="chest" />)
    expect(screen.getAllByText(/chest \/ bust/i).length).toBeGreaterThanOrEqual(1)
  })

  it('renders lower body diagram for trousers/salwar', () => {
    render(<BodyDiagram diagramKey="lower" activeRegion="thigh" />)
    expect(screen.getByRole('img', { name: /lower/i })).toBeInTheDocument()
  })
})

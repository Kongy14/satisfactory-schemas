import { useState } from 'react'
import { wikiFull } from '../data/game'

/** Icon loaded from the Satisfactory wiki, with initials if it can't load. */
export function Icon({ src, label, size = 28 }: { src: string | null; label: string; size?: number }) {
  // 0: thumbnail, 1: full-size image, 2: initials
  const [step, setStep] = useState(0)
  if (!src || step >= 2) {
    const ini = label.split(/[\s'-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
    return (
      <span className="icon icon-fallback" style={{ width: size, height: size, fontSize: size * 0.38 }} title={label}>
        {ini}
      </span>
    )
  }
  return (
    <img className="icon" src={step === 0 ? src : wikiFull(src)} alt={label} title={label} width={size} height={size}
      loading="lazy" referrerPolicy="no-referrer" onError={() => setStep(s => s + 1)} />
  )
}

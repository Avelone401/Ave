import { useEffect } from 'react'

function getDecimalPlaces(stepStr: string): number {
  const dot = stepStr.indexOf('.')
  if (dot === -1) return 0
  return Math.max(0, stepStr.length - dot - 1)
}

/**
 * Enables smooth mouse-wheel control across every `<input type="range">` slider
 * in Ave without leaking scroll events to the canvas or parent containers.
 */
export function useGlobalSliderWheel() {
  useEffect(() => {
    const valueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set

    function onWheel(event: WheelEvent) {
      const target = event.target
      if (!(target instanceof HTMLInputElement) || target.type !== 'range') return
      if (target.disabled || target.readOnly) return

      const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX
      if (rawDelta === 0) return

      event.preventDefault()
      event.stopPropagation()

      const min = target.min !== '' && Number.isFinite(Number(target.min)) ? Number(target.min) : 0
      const max = target.max !== '' && Number.isFinite(Number(target.max)) ? Number(target.max) : 100
      const stepNum =
        target.step !== '' && target.step !== 'any' && Number(target.step) > 0
          ? Number(target.step)
          : 1
      const decimals = target.step !== '' && target.step !== 'any' ? getDecimalPlaces(target.step) : 0
      const current = Number(target.value)
      if (!Number.isFinite(current)) return

      const direction = rawDelta < 0 ? 1 : -1
      const multiplier = event.shiftKey ? 5 : 1
      const candidate = current + direction * stepNum * multiplier
      const snapped = min + Math.round((candidate - min) / stepNum) * stepNum
      const clamped = Math.min(max, Math.max(min, Number(snapped.toFixed(decimals))))
      if (clamped === current) return

      const nextStr = String(clamped)
      if (valueSetter) {
        valueSetter.call(target, nextStr)
      } else {
        target.value = nextStr
      }
      target.dispatchEvent(new Event('input', { bubbles: true }))
    }

    window.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', onWheel, { capture: true })
  }, [])
}

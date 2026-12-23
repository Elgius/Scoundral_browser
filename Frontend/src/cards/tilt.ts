export function tiltCard(event: React.PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'touch' || event.currentTarget.disabled) return
  const button = event.currentTarget
  const rect = button.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width - .5
  const y = (event.clientY - rect.top) / rect.height - .5
  // A double-size gradient centers on the pointer at the inverse background position.
  button.style.setProperty('--glint', `${50 - x * 100}% ${50 - y * 100}%`)
  button.style.setProperty('--tilt', `rotateX(${-y * 18}deg) rotateY(${x * 24}deg)`)
}

export function resetTilt(event: React.PointerEvent<HTMLButtonElement>) {
  event.currentTarget.style.removeProperty('--tilt')
}

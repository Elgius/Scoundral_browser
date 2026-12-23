import { useSyncExternalStore } from 'react'

const key = 'scoundral:animations'
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set<() => void>()

function readChoice(): 'on' | 'off' | undefined {
  try {
    const value = localStorage.getItem(key)
    if (value === 'on' || value === 'off') return value
  } catch { /* Storage is optional in private browsing. */ }
}
let choice = readChoice()

export function animationsEnabled() {
  return choice ? choice === 'on' : !reduced.matches
}

function notify() {
  listeners.forEach(listener => listener())
}

function storageChanged(event: StorageEvent) {
  if (event.key !== null && event.key !== key) return
  choice = readChoice()
  notify()
}

export function subscribeMotion(listener: () => void) {
  if (!listeners.size) {
    reduced.addEventListener('change', notify)
    window.addEventListener('storage', storageChanged)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      reduced.removeEventListener('change', notify)
      window.removeEventListener('storage', storageChanged)
    }
  }
}

export function setAnimations(enabled?: boolean) {
  choice = enabled === undefined ? undefined : enabled ? 'on' : 'off'
  try {
    if (choice) localStorage.setItem(key, choice)
    else localStorage.removeItem(key)
  } catch { /* Keep the in-memory choice for this page. */ }
  notify()
}

export function useAnimations() {
  return useSyncExternalStore(subscribeMotion, animationsEnabled)
}

export function useDeviceDefault() {
  return useSyncExternalStore(subscribeMotion, () => choice === undefined)
}

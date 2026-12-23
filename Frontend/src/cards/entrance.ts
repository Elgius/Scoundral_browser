// Layer smooth noise at several scales to give the fog soft rolling edges.
function cloudField() {
  const grid = Float32Array.from({ length: 256 * 256 }, () => Math.random() - .5)
  const smooth = (v: number) => v * v * (3 - 2 * v)
  const at = (x: number, y: number) => grid[(y & 255) * 256 + (x & 255)]
  return (x: number, y: number) => {
    const left = Math.floor(x), top = Math.floor(y)
    const u = smooth(x - left), v = smooth(y - top)
    const row = (j: number) => at(left, j) * (1 - u) + at(left + 1, j) * u
    return row(top) * (1 - v) + row(top + 1) * v
  }
}

export function disperse(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const noise = cloudField()
  const w = canvas.width = 240
  const h = canvas.height = Math.round(w * Math.min(1.6, innerHeight / innerWidth))
  const frame = ctx.createImageData(w, h)
  const start = performance.now()
  let id = 0
  function draw(now: number) {
    const t = (now - start) / 3000
    if (t >= 1) {
      ctx!.clearRect(0, 0, w, h)
      return
    }
    const scale = 1 / (1 + t * .85)
    for (let i = 0; i < w * h; i++) {
      const x = (i % w) / w - .5
      const y = Math.floor(i / w) / h - .54
      const a = x * 6 * scale
      const b = y * 6 * h / w * scale + t
      const cloud = noise(a,b) + .5 * noise(a*2 + t,b*2) +
        .25 * noise(a*4,b*4 - t) + .125 * noise(a*8,b*8)
      const edge = Math.sqrt(x*x + y*y) + cloud * .28 - t * 1.25
      const density = Math.max(0, Math.min(1, (edge + .32) * 3))
      const shade = 97 + cloud * 100
      frame.data[i*4] = shade
      frame.data[i*4+1] = shade - 14
      frame.data[i*4+2] = shade + 46
      frame.data[i*4+3] = density * (240 + cloud * 35)
    }
    ctx!.putImageData(frame, 0, 0)
    id = requestAnimationFrame(draw)
  }
  draw(start)
  return () => cancelAnimationFrame(id)
}

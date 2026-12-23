import { useAnimations } from './preferences'
import { useEffect, useRef, useState } from 'react'
import { disperse } from "./entrance"

export function Mist() {
  const ref = useRef<HTMLCanvasElement>(null)
  const fog = useRef<HTMLCanvasElement>(null)
  const animate = useAnimations()
  // Enabling effects mid-run should not replay the opening fog.
  const [entrance, setEntrance] = useState(animate)
  if (!animate && entrance) setEntrance(false)
  useEffect(() => {
    if (entrance) return disperse(fog.current!)
  }, [entrance])
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const colors = [[16,9,39],[29,16,60],[46,24,86],[68,33,114],[90,44,139],[112,56,154]]
    function paint() {
      const w = canvas.width = Math.ceil(innerWidth / 5)
      const h = canvas.height = Math.ceil(innerHeight / 5)
      const frame = ctx.createImageData(w,h)
      const t = performance.now() / 8500
      const {sin,cos} = Math
      for(let i=0;i<w*h;i++){
        const x = (i%w-w/2)*7/h
        const y = (Math.floor(i/w)-h/2)*7/h
        let a=x,b=y
        for(let j=1;j<=4;j++){
          a+=1.35*sin(b*j+t)/j
          b+=1.3*cos(a*j-t)/j
        }
        const v = sin(3*a+2*b+t)*.55 + .28*cos(6*b-3*a)+.17*sin(10*a+5*b)
        frame.data.set(colors[Math.floor((v+1)*2.99)],4*i)
        frame.data[4*i+3]=255
      }
      ctx.putImageData(frame,0,0)
    }
    paint()
    const timer = !animate ? undefined : setInterval(paint,85)
    window.addEventListener('resize',paint)
    return ()=>{ clearInterval(timer); window.removeEventListener('resize',paint) }
  },[animate])
  return <>
    <canvas ref={ref} aria-hidden="true"/>
    <canvas className="entrance-fog" ref={fog} aria-hidden="true"/>
  </>
}

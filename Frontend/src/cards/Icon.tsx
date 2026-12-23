const icons = {
 trophy: <>
        <path fill="#db7818" d="M0 3h3V1h10v2h3v5h-2v2h-3v1H9v2h3v2H4v-2h3v-2H5v-1H2V8H0zm1 2v2h1v1h2V5zm11 0v3h2V7h1V5z" fillRule="evenodd"/>
        <path fill="#ffcd43" d="M3 1h10v6h-1v2h-2v1H6V9H4V7H3zm2 12h6v1H5z"/>
        <path fill="#fff5ac" d="M3 1h10v1H3zm1 2h1v4H4z"/>
        <path fill="#a32867" d="M7 3h2v1h1v3H9v1H7V7H6V4h1z"/>
       </>,
 coin: <><path fill="#cf7213" d="M5 0h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1H5v-1H3v-2H1v-2H0V5h1V3h2V1h2z"/><path fill="#ffcf32" d="M5 1h6v1h2v2h1v7h-2v2H4v-2H2V4h1V2h2z"/><path fill="#fff5ac" d="M5 2h5v2H6v2H4v2H2V5h2V3h1z"/></>,
  lock: <path fill="currentColor" fillRule="evenodd" d="M3 7V3h2V1h6v2h2v4h2v8H1V7zM5 7h6V3H5zM7 10v3h2v-3z"/>,
 heart: <><path fill="#bb2845" d="M1 4h2V2h4v2h2V2h4v2h2v5h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1z"/><path fill="#ff504b" d="M1 4h2V2h4v2h2V2h4v6h-2v2H9v2H6v-2H3V8H1z"/><path fill="#ffccab" d="M3 4h3v1H4v2H3z"/></>,
 sword: <><path fill="#ffcf52" d="M1 13h2v-2h2V9H3V7h2v1h2V6h2V4h2V2h4v4h-2v2h-2v2H9v2h1v2H8v-2H6v1H5v2H1z"/><path fill="ivory" d="M7 8h2V6h2V4h2V2h2v2h-2v2h-2v2H9v2H7z"/></>,
 deck: <><path fill="#9689bf" d="M1 4h11v12H1z"/><path fill="#fff2cc" d="M4 1h11v13H4z"/><path fill="#483877" d="M5 2h9v11H5z"/><path fill="#ffc050" d="M9 4h1v2h2v3h-2v2H9V9H7V6h2z"/></>,
 boot: <><path fill="#db7435" d="M7 2h8v3h-1v7h1v2H1v-4h2V9h3V8h2V5H7z"/><path fill="#ffcf56" d="M7 2h8v2H7zM1 12h13v2H1zM8 6h3v2H8zM3 9h4v2H3zM1 5h4v1H1z"/></>,
 potion: <><path fill="#92cdfc" d="M5 2h6v2h-1v3h2v2h2v5h-2v1H4v-1H2V9h2V7h2V4H5z"/><path fill="#357ae7" d="M4 10h8v3H4z"/><path fill="#fff" d="M4 9h2v2H4z"/><path fill="#df9757" d="M6 0h4v2H6z"/></>,
 torch: <><path fill="#996143" d="M6 8h4v7H6z"/><path fill="#f47b24" d="M7 0h2v2h2v3h2v4H3V4h2v2h1V3h1z"/><path fill="#ffff81" d="M7 4h2v2h1v3H5V7h2z"/><path fill="#9997cb" d="M2 9h12v2H2zM5 12h6v1H5z"/></>,
 sound:<path fill="currentColor" d="M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1zM10 6h2v4h-2zM12 3h2v2h-2zM14 5h1v6h-1zM12 11h2v2h-2z"/>
}
export function Icon({name}:{name:keyof typeof icons}){
  return <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">{icons[name]}</svg>
}

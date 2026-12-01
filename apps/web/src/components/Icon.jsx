const PATHS = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></>,
  calendar: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
  stats: <><path d="M4 20V14M10 20V8M16 20V11M21 20V4" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  library: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  friends: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M16.5 14.8c2.4.4 4.5 2.2 4.5 5.2" /></>,
  coach: <><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z" /><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>,
  play: <polygon points="6,4 20,12 6,20" fill="currentColor" stroke="none" />,
  pause: <><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /></>,
  check: <polyline points="4.5 12.5 9.5 17.5 19.5 6.5" strokeWidth="2.4" />,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  minus: <path d="M5 12h14" />,
  xmark: <><path d="M18 6 6 18M6 6l12 12" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 1 1 0 12h-3" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></>,
  swap: <><path d="M16 3l4 4-4 4M4 7h16M8 21l-4-4 4-4M20 17H4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  chevronRight: <polyline points="9 6 15 12 9 18" />,
  chevronLeft: <polyline points="15 6 9 12 15 18" />,
  chevronDown: <polyline points="6 9 12 15 18 9" />,
  chevronUp: <polyline points="18 15 12 9 6 15" />,
  share: <><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 20h3" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />,
  filter: <polygon points="22 3 2 3 10 12.5 10 19 14 21 14 12.5 22 3" />,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></>,
  scale: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 10a4 4 0 0 1 8 0l-2.2 2.2H10.2z" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  archive: <><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></>,
  /* Routine glyphs & workout equipment */
  dumbbell: <><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></>,
  barbell: <><path d="M2 12h20M5 7v10M8 8.5v7M19 7v10M16 8.5v7" /></>,
  figureStrength: <><circle cx="12" cy="5" r="2.2" /><path d="M4 9h16M8 9l1.5 6L8 21M16 9l-1.5 6L16 21M12 9v5" /></>,
  arm: <path d="M6 15c0-4 2-7 5-7 2 0 3 1.5 3 3.5S12.5 14 11 14c2.5 0 7-.5 7 3.5S14 20 9.5 20C6.5 20 6 17.5 6 15z" />,
  abs: <><rect x="7" y="4" width="10" height="16" rx="3" /><path d="M12 4v16M7 9.5h10M7 14.5h10" /></>,
  legs: <><path d="M8 4v7l-2 9M16 4v7l2 9M8 10h8" /></>,
  pullup: <><path d="M3 5h18M7 5v5l5 3 5-3V5M10 13v7M14 13v7" /></>,
  kettlebell: <><path d="M9 8V6a3 3 0 0 1 6 0v2" /><circle cx="12" cy="14" r="6" /></>,
  plate: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></>,
  machine: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 10h8M12 10v6M8 16h8" /></>,
  figureRun: <><circle cx="15" cy="4.5" r="2" /><path d="M8 10l4-2 3 2 4-1M12 8l-2 6-5 3M10 14l4 2 2 5" /></>,
  bike: <><circle cx="6.5" cy="16.5" r="3.5" /><circle cx="17.5" cy="16.5" r="3.5" /><path d="M6.5 16.5 10 9h4l3.5 7.5M10 9l2.5 7.5" /></>,
  swim: <><path d="M3 17c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0" /><circle cx="16" cy="7" r="2" /><path d="M6 12l4-3 5 2" /></>,
  boxing: <><path d="M7 9a5 5 0 0 1 10 0v4a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4V9z" /><path d="M9 17v3h6v-3" /></>,
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>,
  stretch: <><circle cx="12" cy="5" r="2" /><path d="M5 12l7-3 7 3M12 9v6l-4 5M12 15l4 5" /></>,
  heart: <path d="M12 20s-7-4.5-9-8.8C1.2 7.5 4.2 4 7.5 4c2 0 3.6 1 4.5 2.4C12.9 5 14.5 4 16.5 4 19.8 4 22.8 7.5 21 11.2 19 15.5 12 20 12 20z" />,
  flame: <path d="M12 2c2 3 5 5.2 5 9a5 5 0 1 1-10 0c0-2 .8-3.8 2-5.2.3 1.4 1.2 2.2 2 2.2 0-2.5.2-4.5 1-6z" />,
  bolt: <polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" />,
  trophy: <><path d="M6 4h12v5a6 6 0 0 1-12 0V4z" /><path d="M6 6H3v2a3 3 0 0 0 3 3M18 6h3v2a3 3 0 0 1-3 3M12 15v5M8 20h8" /></>,
  medal: <><circle cx="12" cy="14" r="6" /><path d="M9 3h6l-1 5h-4z" /></>,
  crown: <path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8z" />,
  star: <polygon points="12 3 14.9 8.9 21 9.8 16.5 14.1 17.6 20.5 12 17.4 6.4 20.5 7.5 14.1 3 9.8 9.1 8.9 12 3" />,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /></>,
  shield: <path d="M12 3 4 6v6c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V6z" />,
  flag: <><path d="M5 3v18M5 4h12l-2 4 2 4H5" /></>,
}

export default function Icon({ name = 'dumbbell', size = 20, className = '', ...rest }) {
  const shape = PATHS[name] || PATHS.dumbbell
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {shape}
    </svg>
  )
}

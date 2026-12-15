/** A single axonometric drawing. Faces, drafting lines and paths share a 2:1 grid. */
function Pier({ x, y, r, light = false }: { x: number; y: number; r: number; light?: boolean }) {
  const top = `0,${-r / 2} ${r},0 0,${r / 2} ${-r},0`;
  return (
    <g transform={`translate(${x} ${y})`} strokeLinejoin="round">
      <path d={`M${-r} 0 L0 ${r / 2}V500H${-r}Z`} fill={light ? '#48aa81' : '#126049'} />
      <path d={`M${r} 0 L0 ${r / 2}V500H${r}Z`} fill={light ? '#165a43' : '#0a322a'} />
      {[-1, 1].map((side) => (
        <g key={side} transform={`matrix(${side} -.5 0 1 0 ${r / 2})`}>
          <rect width={r} height="500" fill="url(#ribs)" opacity={side === 1 ? 0.43 : 0.8} />
          <path d={`M0 0V480M${r} 0V480M0 7H${r}`} fill="none" stroke="#9ae0b6" strokeWidth=".8" />
        </g>
      ))}
      <polygon
        points={top}
        stroke="#b1e4c0"
        strokeWidth="1.25"
        fill={light ? '#a8edbc' : '#217954'}
      />
      <polygon points={top} fill="url(#terrace)" opacity={light ? 0.32 : 0.7} />
      <polygon points={top} fill="none" stroke="#e2ffdc" opacity=".58" transform="scale(.88)" />
    </g>
  );
}

export function AuthWorkflowVisual() {
  return (
    <svg
      className="auth-drawing"
      viewBox="0 0 760 510"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <pattern id="ribs" width="6" height="12" patternUnits="userSpaceOnUse">
          <path stroke="#072e24" strokeWidth="2" d="M1 0v12" />
          <path stroke="#8ed5a6" d="M3 0v12" />
        </pattern>
        <pattern id="terrace" width="8" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 0l8 4M-4 2l8 4M4-2l8 4" stroke="#0a4735" strokeWidth=".72" />
        </pattern>
        <pattern id="plan" width="152" height="76" patternUnits="userSpaceOnUse">
          <path d="M0 0l152 76M152 0L0 76" stroke="#87d69e" strokeWidth=".65" />
        </pattern>
      </defs>
      <path fill="url(#plan)" opacity=".23" d="M0 207 254 80 474 190 760 47V510H0Z" />
      <g stroke="#96dbaa" opacity=".45" strokeWidth=".85">
        <path d="M-10 342 678 -2M-10 253 510 513M71 521 768 172.5M226 80 772 353" />
        <path strokeDasharray="4 5" d="M75 205v150m195-252v238M520 23v134M702 46v246M400 155v286" />
        <path d="M67 235h16m-8-8v16M262 144h16m-8-8v16M512 53h16m-8-8v16m84 7h16m-8-8v16" />
      </g>
      <Pier x={520} y={138} r={142} />
      <Pier x={270} y={231} r={120} />
      <Pier x={726} y={275} r={132} />
      <Pier x={53} y={368} r={124} />
      <Pier x={444} y={373} r={164} light />
      <g
        className="auth-trace"
        stroke="#dbffb3"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          pathLength="1"
          d="M-12 335.5 53 368l114-57v-28.5L270 231l110 55v54l64 32 164-82v-73l-88-44v-36l244-122"
        />
        <path
          pathLength="1"
          d="M270 231l99-49.5V118l76-38 75 37.5V138M444 372l76 38 133-66.5v-32L726 275l75 37.5"
        />
      </g>
      {[
        [53, 368],
        [270, 231],
        [444, 372],
        [520, 138],
        [726, 275],
      ].map(([x, y]) => (
        <g
          key={x}
          transform={`translate(${x} ${y}) scale(1 .55)`}
          fill="#092e22"
          stroke="#edffcd"
          strokeWidth="2"
        >
          <circle r="17" />
          <circle r="7" fill="#e2ffbc" />
        </g>
      ))}
    </svg>
  );
}

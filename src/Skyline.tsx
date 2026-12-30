// Decorative line drawing. Each tower has a sunlit face and a shaded return.
function Tower({x, y, width, depth, floors}: {
  x: number; y: number; width: number; depth: number; floors: number;
}) {
  const bottom = 205;
  const rise = width * .23;
  const right = width + depth;
  return <g transform={`translate(${x} ${y})`}>
    <path fill="#edf6ff" d={`M0 ${rise} L${width} 0 V${bottom} H0Z`} />
    <path fill="#d4e8ff" d={`M${width} 0 l${depth} ${depth*.37} V${bottom} H${width}Z`} />
    {Array.from({length: floors}, (_, i) =>
      <path key={i} d={`M0 ${rise+6+i*7} l${width} ${-rise} l${depth} ${depth*.37}`} />)}
    {Array.from({length: Math.floor(right/6)}, (_, i) => {
      const dx = (i+1)*6;
      return <path key={i} d={`M${dx} ${dx < width ? (width-dx)*.23 : (dx-width)*.37} v180`} />;
    })}
  </g>;
}

export function Skyline() {
  return <svg aria-hidden="true" className="skyline" viewBox="0 0 640 192" fill="none" stroke="#80afe9" strokeWidth=".85" strokeLinejoin="round">
    <g opacity=".54" fill="#c6e1ff" stroke="none">
      <path d="M0 180V145H42V124H62V138H82V110H118V131H145V95H160V90H178V135H197V107H219V119H245V81H266V119H307V56H343V102H376V85H413V125H462V75H505V110H530V85H565V120H596V95H640V192H0Z"/>
    </g>
    <g opacity=".75">
      <path d="M128 82h62m-54-5q3-9 14-8c5-15 26-13 30 1q12-1 15 7h12M480 48h72m-64-5q3-8 12-7c3-12 22-14 27 1q8-2 12 6h24"/>
      <path d="M238 54q6-2 11 4 3-7 10-8m1 18q5-2 9 3 3-5 7-6M345 33q5-2 10 3 3-6 9-7"/>
    </g>
    <Tower x={270} y={89} width={36} depth={18} floors={14}/>
    <Tower x={325} y={66} width={42} depth={18} floors={18}/>
    <path d="M403 33V12m7 21V22m-22 19V32l20-5 12 5v8" />
    <Tower x={369} y={34} width={42} depth={24} floors={21}/>
    <Tower x={427} y={71} width={30} depth={18} floors={17}/>
    <Tower x={475} y={106} width={42} depth={24} floors={12}/>
    <Tower x={302} y={126} width={48} depth={18} floors={10}/>
    <Tower x={544} y={80} width={36} depth={18} floors={14}/>
    <g strokeWidth="1.25" fill="#e5f2ff">
      {[164,244].map(x => <g key={x}>
        <path d={`M${x-5} 177 l4-95 h3 l6 95Z`}/>
        {[24,40,56,72,88,104].map((w,i) => <path key={w} fill="none" d={`M${x-w} 164 L${x} ${116-i*6} L${x+w} 164`}/>)}
      </g>)}
      <path d="M32 164H550V171H32Z"/>
    </g>
    {[58,85,103,277,296,369,393,450,467,534,562,605].map(x =>
      <g key={x} transform={`translate(${x} ${150+x%14})`} fill="#dbeeff">
        <path d="M0 11C-17 12-12-4-9-5C-11-20 9-22 9-8C20 1 12 12 0 11Z"/>
        <path d="M0 21V-9m0 9 5-4M0 6l-5-4"/>
      </g>)}
  </svg>;
}

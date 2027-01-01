export interface IconGlyph {
  viewBox: string;
  paths: ReadonlyArray<string>;
}

export function Icon({ glyph, size }: { glyph: IconGlyph; size: number; decorative?: boolean }) {
  return (
    <svg viewBox={glyph.viewBox} width={size} height={size} fill="currentColor" aria-hidden="true">
      {glyph.paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/*
 * Digits in the style of the magnetic ink line at the foot of a cheque.
 * Drawn as blocks on a 7 by 9 grid, so no font file is needed.
 */
const SHAPES: Record<string, string> = {
  "0": "M0 0h7v9H0zM1 1v7h5V1z",
  "1": "M1 0h3v5h2v4H0V5h3V1H1z",
  "2": "M1 0h5v5H2v3h4v1H1V4h4V1H1z",
  "3": "M1 0h5v4h1v5H1V8h3V5H1V4h4V1H1z",
  "4": "M0 0h2v4h3V2h2v7H5V5H0z",
  "5": "M0 0h7v1H1v3h6v5H0V8h6V5H0z",
  "6": "M0 0h4v1H1v3h6v5H0zM1 5v3h5V5z",
  "7": "M0 0h7v5H4v4H3V4h3V1H1v1H0z",
  "8": "M1 0h5v4h1v5H0V4h1zM2 1v3h3V1zM2 5v3h3V5z",
  "9": "M0 0h7v9H5V5H0zM1 1v3h5V1z",
  // Transit: goes around the bank's number
  "|": "M0 0h2v9H0zM4 0h3v3H4zM4 6h3v3H4z",
  // On-us: goes around the cheque number
  '"': "M0 2h1.6v5H0zM2.8 2h1.6v5H2.8zM5.6 5H7v2H5.6z",
};

export function Micr({ text, height = 17 }: { text: string; height?: number }) {
  const step = 9;
  const glyphs = [...text].filter((character) => character in SHAPES);
  const width = Math.max(1, glyphs.length * step - 2);
  return (
    <svg className="micr" height={height} width={(width / 9) * height} viewBox={`0 0 ${width} 9`} fill="currentColor" fillRule="evenodd" aria-hidden="true">
      {glyphs.map((character, index) => <path key={index} d={SHAPES[character]} transform={`translate(${index * step} 0)`} />)}
    </svg>
  );
}

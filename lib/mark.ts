// One continuous S-shaped ridge and two rotationally symmetric returns.
// The same geometry drives the header, posters, favicon and standalone vector.
export const mark = {
  path: [
    'M13.05 13.53 A15.15 15.15 0 0 1 24 8.85 A4.4 4.4 0 0 1 24 17.65 A17.1 17.1 0 0 0 7.09 37.27',
    'M2.5 23.79 A21.5 21.5 0 0 1 24 2.5 A10.75 10.75 0 0 1 24 24 A10.75 10.75 0 0 0 24 45.5 A21.5 21.5 0 0 0 45.5 24.21',
    'M40.91 10.73 A17.1 17.1 0 0 1 24 30.35 A4.4 4.4 0 0 0 24 39.15 A15.15 15.15 0 0 0 34.95 34.47',
  ].join(' '),
  angle: -16,
  weight: 4.1,
  red: '#e2472a',
  night: '#ff745b',
}

export function vectorIcon(mode: 'mark' | 'tab' | 'touch') {
  const viewBox = mode === 'touch' ? '-9 -9 66 66' : '0 0 48 48'
  const theme =
    mode === 'tab'
      ? '<style>@media(prefers-color-scheme:dark){path{stroke:' + mark.night + '}}</style>'
      : ''
  const paper = mode === 'touch' ? '<rect x="-9" y="-9" width="66" height="66" fill="#faf9f6"/>' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="512" height="512">
  <title>TasteDNA</title>
  ${theme}${paper}<path d="${mark.path}" transform="rotate(${mark.angle} 24 24)" fill="none" stroke="${mark.red}" stroke-width="${mark.weight}" stroke-linecap="round"/>
</svg>
`
}

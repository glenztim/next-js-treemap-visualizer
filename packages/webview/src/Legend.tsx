/** What the colours and borders mean. The swatches use the same CSS classes as the cells. */
const ENTRIES = [
  ['cell-leaf cell-server', 'server'],
  ['cell-leaf cell-client', 'client'],
  ['cell-leaf cell-client cell-client-start', '"use client" starts here'],
  ['cell-passed', 'passed in'],
  ['cell-external', 'from a package'],
  ['cell-marked', 'marked'],
] as const;

export function Legend() {
  return (
    <ul className="legend">
      {ENTRIES.map(([className, text]) => (
        <li key={text}>
          <span className={`swatch ${className}`} />
          {text}
        </li>
      ))}
    </ul>
  );
}

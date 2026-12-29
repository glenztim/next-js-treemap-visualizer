export interface MenuItem {
  label: string;
  run: () => void;
}

/** The right-click menu. The parent closes it on any click, Esc or a resize. */
export function ContextMenu({ x, y, items }: { x: number; y: number; items: MenuItem[] }) {
  return (
    <ul
      className="menu"
      // Kept inside the window: a menu near the right or lower edge opens to the other side.
      style={{ left: Math.min(x, window.innerWidth - 150), top: Math.min(y, window.innerHeight - 28 * items.length - 8) }}
    >
      {items.map((item) => (
        <li key={item.label}>
          <button onClick={item.run}>{item.label}</button>
        </li>
      ))}
    </ul>
  );
}

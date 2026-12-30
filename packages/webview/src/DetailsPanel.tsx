import type { Details, FileLink } from './details';
import { vscode } from './vscodeApi';

function Link({ link, children }: { link: FileLink; children: React.ReactNode }) {
  return (
    <button
      className={link.current ? 'file-link file-link-current' : 'file-link'}
      title={`Open ${link.file}, line ${link.line}`}
      onClick={() => vscode.postMessage({ type: 'openFile', file: link.file, line: link.line })}
    >
      {children}
    </button>
  );
}

interface Props {
  details?: Details;
  open: boolean;
  onToggle: () => void;
}

/**
 * The thin bar that opens and closes the details, and, while open, the panel beside it: what is
 * known about the clicked box. Everything it says comes from describeBox().
 */
export function DetailsPanel({ details, open, onToggle }: Props) {
  const action = open ? 'Hide the details' : 'Show the details';
  return (
    <>
      <button className="details-toggle" title={action} aria-label={action} aria-expanded={open} onClick={onToggle}>
        <span aria-hidden="true">{open ? '›' : '‹'}</span>
      </button>
      {open && <PanelContent details={details} />}
    </>
  );
}

function PanelContent({ details }: { details?: Details }) {
  return (
    <aside className="details">
      {!details ? (
        <p className="details-muted">Nothing is selected. Click on an element to see detailed information.</p>
      ) : (
        <>
          <h2>{details.title}</h2>
          <p className="details-muted">{details.kind}</p>
          {details.location && <Link link={details.location}>{details.location.label}</Link>}
          {details.path && <p>{details.path}</p>}
          <dl>
            {details.facts.map(([label, text]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          {details.list && (
            <>
              <h3>{details.list.heading}</h3>
              <ul>
                {details.list.links.map((link, i) => (
                  <li key={i}>
                    <Link link={link}>
                      {link.label}
                      <span className="details-muted">
                        {' '}
                        {link.file.split('/').pop()}:{link.line}
                        {link.current && ' · this box'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </aside>
  );
}

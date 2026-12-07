type Props = {
  urls: string[];
  title: string;
  empty?: string;
  className?: string;
};

/** Public list of Service Connector https links (no secrets). */
export function ConnectorLinks({ urls, title, empty, className }: Props) {
  const links = urls.filter((u) => /^https:\/\//i.test(u.trim()));
  return (
    <div className={className ?? "flex flex-col gap-1"}>
      <h3 className="font-medium text-zinc-100">{title}</h3>
      {links.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {links.map((url) => (
            <li key={url} className="min-w-0">
              <a href={url} target="_blank" rel="noopener noreferrer" className="link-accent break-all font-mono text-xs">
                {url}
              </a>
            </li>
          ))}
        </ul>
      ) : empty ? (
        <p className="text-xs text-zinc-500">{empty}</p>
      ) : null}
    </div>
  );
}

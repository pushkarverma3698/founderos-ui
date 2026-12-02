const PREFIX = "Link: ";

/** A detail line. The "Link: <url>" line becomes a tap target when the url is http(s). */
export function DetailLine({ line, href }: { line: string; href: string | undefined }) {
  if (href && line === `${PREFIX}${href}`) {
    return (
      <>
        {PREFIX}
        <a href={href} target="_blank" rel="noopener noreferrer">{href}</a>
      </>
    );
  }
  return <>{line}</>;
}

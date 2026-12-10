export function MatchedName({ name, query }: { name: string; query: string }) {
  const term = query.split("#", 1)[0].trim();
  const start = term ? name.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (start < 0) return name;
  return <>{name.slice(0, start)}<mark>{name.slice(start, start + term.length)}</mark>{name.slice(start + term.length)}</>;
}

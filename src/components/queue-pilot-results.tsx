import { queuePilotReport } from "@/lib/queue-pilot";

const ratio = (count: number, total: number) => total ? count + "/" + total + " (" + Math.round(100 * count / total) + "%)" : "No eligible observations yet";
export async function QueuePilotResults() {
  const data = await queuePilotReport().catch(() => null);
  return <section className="card">
    <h2>Queue games pilot</h2>
    {!data ? <p role="status">Queue-game measurements could not load. Retry before evaluating the pilot.</p>
      : !data.start ? <p>The two-week window begins with the first eligible volunteer.</p>
      : data.expired ? <p>The reporting window has ended. The daily cleanup retires participant records.</p>
      : <>
        <p>{data.members} consenting accounts. Measurement runs from {data.start} up to {data.until}, exclusive, in UTC.</p>
        <dl>
          <dt>First moves per open</dt><dd>{ratio(data.starts, data.opens)}</dd>
          <dt>Finishes among started game-days</dt><dd>{ratio(data.finishes, data.starts)}</dd>
          <dt>Game-days with a copied challenge or result link</dt><dd>{data.shares}</dd>
          <dt>Shared-link visitors who started via a shared link</dt><dd>{ratio(data.arrivals, data.recipients)}</dd>
          <dt>Started another day’s daily chart within seven days</dt><dd>{ratio(data.returned, data.mature)}</dd>
        </dl>
        <p>Game-days count each account, game and UTC date once, across daily and practice boards. Shared visits count marked links, including self-opens. Shared visitors and returners count distinct accounts.
          Returns include only first daily starts with seven subsequent full days of observation. Staff, fixture accounts and withdrawals are excluded.
          Anyone can play as a guest. These opt-in numbers cover signed-in volunteers.</p>
      </>}
  </section>;
}

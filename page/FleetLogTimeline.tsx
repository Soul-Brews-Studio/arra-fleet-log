import { EmptyState } from '@arra/ui';
import type { FleetChannel, FleetMessage } from './fleetLogMock';
import { actor, formatFleetTime, preview, threadEndpoint } from './fleetLogModel';

const channelTone: Record<FleetChannel, string> = {
  maw: 'fl:bg-accent/15 fl:text-accent',
  vault: 'fl:bg-success/15 fl:text-success',
  webhook: 'fl:bg-warning/15 fl:text-warning',
  discord: 'fl:bg-white/10 fl:text-text-secondary',
  'agent-team': 'fl:bg-accent/15 fl:text-accent',
  git: 'fl:bg-success/15 fl:text-success',
};

export function ChannelBadge({ channel }: { channel: FleetChannel | string }) {
  const tone = channelTone[channel as FleetChannel] ?? 'fl:bg-white/10 fl:text-text-secondary';
  return <span className={`fl:inline-flex fl:w-fit fl:shrink-0 fl:items-center fl:rounded-md fl:px-2 fl:py-0.5 fl:font-mono fl:text-[11px] ${tone}`}>{channel}</span>;
}

function Time({ ts }: { ts: number }) {
  return <time className="fl:font-mono fl:text-xs fl:text-text-muted" dateTime={new Date(ts).toISOString()}>{formatFleetTime(ts)}</time>;
}

function TimelineRow({ message, active, onSelect }: { message: FleetMessage; active: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={`fl:grid fl:w-full fl:min-w-0 fl:cursor-pointer fl:gap-2 fl:rounded-xl fl:border fl:p-4 fl:text-left fl:font-[inherit] fl:transition-colors fl:duration-150 fl:md:grid-cols-[10rem_auto_minmax(0,0.8fr)_minmax(0,1.4fr)] fl:md:items-start ${active ? 'fl:border-accent fl:bg-accent/10' : 'fl:border-border fl:bg-bg-card fl:hover:border-accent/50'}`}
      >
        <Time ts={message.ts} />
        <ChannelBadge channel={message.channel} />
        <span className="fl:min-w-0 fl:break-words fl:text-sm fl:font-medium fl:text-text-primary">{actor(message.fromId)} → {actor(message.toId)}</span>
        <span className="fl:min-w-0 fl:text-sm fl:leading-6 fl:text-text-secondary">{preview(message.text)}</span>
      </button>
    </li>
  );
}

export function FleetTimeline({ messages, activeThread, onSelect, emptyText }: {
  messages: FleetMessage[];
  activeThread: string;
  onSelect: (threadKey: string) => void;
  emptyText: string;
}) {
  if (!messages.length) return <EmptyState title="No fleet messages">{emptyText}</EmptyState>;
  return (
    <ol className="fl:flex fl:min-w-0 fl:flex-col fl:gap-2" aria-label="Fleet log timeline">
      {messages.map((message) => (
        <TimelineRow
          key={message.id}
          message={message}
          active={Boolean(message.threadKey) && message.threadKey === activeThread}
          onSelect={() => { if (message.threadKey) onSelect(message.threadKey); }}
        />
      ))}
    </ol>
  );
}

export function FleetThreadView({ threadKey, messages, loading, error }: {
  threadKey: string;
  messages: FleetMessage[];
  loading: boolean;
  error: string;
}) {
  if (!threadKey) return <EmptyState title="No thread selected">Select a timeline row to inspect its reconciled thread.</EmptyState>;
  return (
    <aside className="fl:flex fl:min-w-0 fl:flex-col fl:gap-3 fl:rounded-xl fl:border fl:border-border fl:bg-bg-card fl:p-4" aria-labelledby="fleet-thread-title">
      <div className="fl:min-w-0">
        <p className="fl:font-mono fl:text-[11px] fl:uppercase fl:tracking-wide fl:text-accent">Thread view</p>
        <h2 id="fleet-thread-title" className="fl:mt-1 fl:break-all fl:text-base fl:font-semibold fl:text-text-primary">{threadKey}</h2>
        <p className="fl:mt-1 fl:break-all fl:font-mono fl:text-xs fl:text-text-muted">GET {threadEndpoint(threadKey)}</p>
      </div>
      {loading && <p className="fl:text-sm fl:text-text-secondary">Loading thread…</p>}
      {error && <p className="fl:text-sm fl:text-red-400">{error}</p>}
      {!loading && !error && !messages.length && <p className="fl:text-sm fl:text-text-secondary">This thread has no ingested messages.</p>}
      {messages.map((message) => (
        <article key={message.id} className="fl:rounded-lg fl:border fl:border-border fl:bg-bg-secondary fl:p-3">
          <div className="fl:flex fl:flex-wrap fl:items-center fl:gap-2"><ChannelBadge channel={message.channel} /><Time ts={message.ts} /></div>
          <p className="fl:mt-2 fl:text-sm fl:font-medium fl:text-text-primary">{actor(message.fromId)} → {actor(message.toId)}</p>
          <p className="fl:mt-1 fl:whitespace-pre-wrap fl:text-sm fl:leading-6 fl:text-text-secondary">{message.text ?? 'No text captured.'}</p>
          <p className="fl:mt-2 fl:break-all fl:font-mono fl:text-xs fl:text-text-muted">{message.rawPath ?? 'rawPath: null'}</p>
        </article>
      ))}
    </aside>
  );
}

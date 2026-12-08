import { PillRow, pillClass, UI } from '@arra/ui';
import type { ReactNode } from 'react';
import { FLEET_CHANNELS, type FleetChannel, type FleetLogFilters } from './fleetLogMock';

export const inputClass = `${UI.input} fl:min-w-0`;
const labelClass = 'fl:flex fl:min-w-0 fl:flex-col fl:gap-1.5 fl:text-[11px] fl:font-mono fl:uppercase fl:tracking-wide fl:text-text-muted';
const ghostButton = UI.btn;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <label className={labelClass} htmlFor={id}>{label}{children}</label>;
}

export function FleetLogFilterBar({ filters, onChange, onToggle, onReset }: {
  filters: FleetLogFilters;
  onChange: (updates: Partial<FleetLogFilters>) => void;
  onToggle: (channel: FleetChannel) => void;
  onReset: () => void;
}) {
  return (
    <section className="fl:mb-4 fl:flex fl:flex-col fl:gap-4 fl:rounded-xl fl:border fl:border-border fl:bg-bg-card fl:p-4" aria-label="Fleet log filters">
      <div className="fl:grid fl:gap-3 fl:lg:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,0.8fr))_auto] fl:lg:items-end">
        <Field id="fleet-log-query" label="Search text">
          <input id="fleet-log-query" className={inputClass} type="search" placeholder="handoff, customer, schema…" value={filters.query} onChange={(event) => onChange({ query: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-from" label="From">
          <input id="fleet-log-from" className={inputClass} placeholder="m5:digger" value={filters.from} onChange={(event) => onChange({ from: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-to" label="To">
          <input id="fleet-log-to" className={inputClass} placeholder="oracle-support" value={filters.to} onChange={(event) => onChange({ to: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-since" label="Since">
          <input id="fleet-log-since" className={inputClass} type="date" value={filters.since} onChange={(event) => onChange({ since: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-until" label="Until">
          <input id="fleet-log-until" className={inputClass} type="date" value={filters.until} onChange={(event) => onChange({ until: event.currentTarget.value })} />
        </Field>
        <button className={ghostButton} type="button" onClick={onReset}>Reset</button>
      </div>
      <div className="fl:flex fl:flex-wrap fl:items-center fl:gap-3">
        <span className="fl:text-[11px] fl:font-mono fl:uppercase fl:tracking-wide fl:text-text-muted">Channel</span>
        <PillRow label="Channel filter">
          {FLEET_CHANNELS.map((channel) => {
            const selected = filters.channels.includes(channel);
            return (
              <button key={channel} type="button" role="tab" aria-selected={selected} className={pillClass(selected)} onClick={() => onToggle(channel)}>
                {channel}
              </button>
            );
          })}
        </PillRow>
      </div>
    </section>
  );
}

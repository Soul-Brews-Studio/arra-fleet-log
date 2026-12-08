#!/usr/bin/env bun
// bun scripts/ingest-vault.ts [--repo-root PATH] [--db PATH]: ingest a repo's psi/inbox/*.md into fleet_messages.
// Same flags and the same JSON summary as core's scripts/ingest-fleet-vault.ts. Writes to --db, else the arra database.
import { ingestVaultInbox } from '../fl-ingest.ts';

const value = (args: string[], flag: string): string | undefined => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const args = Bun.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: bun scripts/ingest-vault.ts [--repo-root PATH] [--db PATH]\n\nIngest this repo's ψ/inbox/*.md vault messages into fleet_messages.`);
  process.exit(0);
}
console.log(JSON.stringify(ingestVaultInbox({ repoRoot: value(args, '--repo-root'), dbPath: value(args, '--db') }), null, 2));

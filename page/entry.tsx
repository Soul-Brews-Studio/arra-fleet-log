// The bundle's entry (build.ts makes fleet-log.page.mjs from it): the Studio renders `Page` in its own React tree with
// props { host, options, params }. react, react-router-dom and @arra/ui are the Studio's own copies (docs/design/plugin-sdk.md).
import { FleetLogPage } from './FleetLogPage';

export default { name: 'fleet-log', Page: FleetLogPage };

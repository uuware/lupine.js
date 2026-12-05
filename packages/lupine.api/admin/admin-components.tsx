import { ExampleBrowser } from 'lupine.native.components/examples';

/** the components of lupine.native.components: their examples, how they look on a phone or a tablet, and their code */
export const AdminComponentsPage = () => (
  <div style={{ position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column' }}>
    {/* the questions and messages of the admin stay above it (not in this tab, that is hidden when another is open) */}
    <ExampleBrowser overlays={false} />
  </div>
);

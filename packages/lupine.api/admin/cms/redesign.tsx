// What a block showed with a component that is no longer in lupine.web.components (it is in lupine.native.components
// now): a note in its place until the cms is designed again.
export const Redesign = (props: { name: string }) => (
  <div
    class='cms-redesign'
    style={{
      padding: '12px',
      border: '1px dashed var(--primary-border-color, #ccc)',
      borderRadius: '4px',
      color: 'var(--secondary-color, #888)',
      fontSize: '12px',
      textAlign: 'center',
    }}
  >
    {props.name}: waiting for the new design of the cms
  </div>
);

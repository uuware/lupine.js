import { isFrontEnd } from 'lupine.web';
import { CmsDesignControl } from './cms/cms-design-control';

export const AdminPageEditPage = (pageId: string) => {
  if (!isFrontEnd()) {
    return <div>No SSR.</div>;
  }

  return (
    <div style={{ height: '100%' }}>
      <CmsDesignControl pageId={pageId} />
    </div>
  );
};

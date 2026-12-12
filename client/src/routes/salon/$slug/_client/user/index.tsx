import { createFileRoute } from '@tanstack/react-router';

import { throwRedirect } from '~/utils/route-guards';
import { salonPath } from '~/utils/session-paths.util';

export const Route = createFileRoute('/salon/$slug/_client/user/')({
  beforeLoad: ({ params }) => {
    throwRedirect(salonPath(params.slug, '/user/profile'));
  },
});

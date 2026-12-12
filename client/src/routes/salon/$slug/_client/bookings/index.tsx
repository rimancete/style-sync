import { createFileRoute } from '@tanstack/react-router';

import { UserHomeScreen } from '~/screens/User/Home';

export const Route = createFileRoute('/salon/$slug/_client/bookings/')({
  component: BookingsRoute,
});

function BookingsRoute() {
  const { slug } = Route.useParams();

  return <UserHomeScreen slug={slug} />;
}

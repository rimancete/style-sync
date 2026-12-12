import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Booking } from '~/api/bookings/types';
import { createMockAuthResponse, MOCK_ACME } from '~/mocks/auth';
import { server } from '~/mocks/server';
import { useAuthStore } from '~/store/authStore';
import { clearToasts } from '~/hooks/use-toast';
import { renderApp } from '~/test/renderApp';
import { screen } from '~/test/utils';

import '~/i18n/config';

const API_ORIGIN = 'http://localhost:3001';

function resetSession() {
  useAuthStore.getState().clearAuth();
  useAuthStore.persist.clearStorage();
  window.localStorage.clear();
}

function signIn() {
  useAuthStore.getState().setSession(
    createMockAuthResponse({
      email: 'client@test.com',
      role: 'CLIENT',
      customers: [MOCK_ACME],
    })
  );
}

function booking(
  overrides: Partial<Booking> & Pick<Booking, 'id' | 'serviceName' | 'status' | 'scheduledAt'>
): Booking {
  return {
    displayId: 1,
    userId: 'user-1',
    userName: 'Test User',
    customerId: MOCK_ACME.id,
    branchId: 'branch-1',
    branchName: 'Downtown',
    branchTimezone: 'America/Sao_Paulo',
    serviceId: 'service-1',
    professionalId: 'pro-1',
    professionalName: 'Mia',
    totalPrice: '40.00',
    currency: 'USD',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    ...overrides,
  };
}

const sooner = booking({
  id: 'sooner',
  serviceName: 'Sooner cut',
  status: 'PENDING',
  scheduledAt: '2099-01-01T15:00:00.000Z',
  branchTimezone: 'Pacific/Honolulu',
  professionalName: 'Mia',
});

const later = booking({
  id: 'later',
  serviceName: 'Later cut',
  status: 'CONFIRMED',
  scheduledAt: '2099-01-02T15:00:00.000Z',
  branchTimezone: 'UTC',
  professionalName: 'Leo',
  branchName: 'Uptown',
});

const completed = booking({
  id: 'completed',
  serviceName: 'Done cut',
  status: 'COMPLETED',
  scheduledAt: '2099-06-01T15:00:00.000Z',
  professionalName: 'Ada',
});

const cancelled = booking({
  id: 'cancelled',
  serviceName: 'Old cut',
  status: 'CANCELLED',
  scheduledAt: '2020-01-01T15:00:00.000Z',
});

const pastPending = booking({
  id: 'past',
  serviceName: 'Past cut',
  status: 'PENDING',
  scheduledAt: '2020-06-01T15:00:00.000Z',
});

function mockBookings(rows: Booking[]) {
  server.use(
    http.get(`${API_ORIGIN}/api/salon/:slug/bookings/my`, () => {
      return HttpResponse.json({
        data: { bookings: rows, total: rows.length, page: 1, limit: 500 },
      });
    })
  );
}

describe('User bookings home', () => {
  beforeEach(() => {
    clearToasts();
    resetSession();
    signIn();
  });

  it('lists upcoming bookings first in the branch timezone, with status and price', async () => {
    mockBookings([completed, later, cancelled, sooner]);

    await renderApp('/salon/acme/bookings');

    expect(await screen.findByText('Sooner cut')).toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: 'Bookings' })).getAllByRole('listitem');

    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Sooner cut'),
      expect.stringContaining('Later cut'),
      expect.stringContaining('Done cut'),
      expect.stringContaining('Old cut'),
    ]);
    expect(items[0]).toHaveTextContent('05:00');
    expect(items[0]).toHaveTextContent('Pending');
    expect(items[0]).toHaveTextContent('Mia');
    expect(items[1]).toHaveTextContent('15:00');
    expect(items[1]).toHaveTextContent('Confirmed');
    expect(items[0].querySelector('article')).toHaveClass('bg-primary/5');
    expect(items[1].querySelector('article')).not.toHaveClass('bg-primary/5');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/salon/acme/bookings'
    );
    expect(screen.queryByRole('link', { name: 'Bookings' })).not.toBeInTheDocument();
  });

  it('filters by status and search, and distinguishes no results from an empty list', async () => {
    mockBookings([sooner, completed]);
    await renderApp('/salon/acme/bookings');
    expect(await screen.findByText('Sooner cut')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByLabelText('Status'));
    await user.click(await screen.findByRole('option', { name: 'Completed' }));

    expect(screen.getByText('Done cut')).toBeInTheDocument();
    expect(screen.queryByText('Sooner cut')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Status'));
    await user.click(await screen.findByRole('option', { name: 'All' }));
    await user.type(screen.getByLabelText('Search bookings'), 'Uptown');

    const noResults = screen.getByText('No results for these filters');
    expect(noResults).toHaveClass('w-full', 'text-center', 'italic');
    expect(screen.queryByText('No bookings')).not.toBeInTheDocument();
  });

  it('shows an empty list without the no-results copy', async () => {
    await renderApp('/salon/acme/bookings');

    expect(await screen.findByText('No bookings')).toHaveClass('w-full', 'text-center', 'italic');
    expect(screen.queryByText('No results for these filters')).not.toBeInTheDocument();
  });

  it('cancels a future booking and drops the action', async () => {
    let rows = [sooner];
    server.use(
      http.get(`${API_ORIGIN}/api/salon/:slug/bookings/my`, () => {
        return HttpResponse.json({
          data: { bookings: rows, total: rows.length, page: 1, limit: 500 },
        });
      }),
      http.delete(`${API_ORIGIN}/api/salon/:slug/bookings/:id`, () => {
        rows = rows.map((row) => ({ ...row, status: 'CANCELLED' as const }));
        return new HttpResponse(null, { status: 204 });
      })
    );

    await renderApp('/salon/acme/bookings');
    const cancelButton = await screen.findByRole('button', { name: 'Cancel Sooner cut' });
    expect(cancelButton).toHaveClass('border', 'border-border', 'hover:scale-[1.03]');
    const user = userEvent.setup();
    await user.click(cancelButton);
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));

    expect(await screen.findByText('Booking cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Sooner cut' })).not.toBeInTheDocument();
    expect(screen.getByText(/Cancelled/)).toBeInTheDocument();
  });

  it('keeps the dialog open and shows a translated conflict', async () => {
    let rows = [sooner];
    server.use(
      http.get(`${API_ORIGIN}/api/salon/:slug/bookings/my`, () => {
        return HttpResponse.json({
          data: { bookings: rows, total: rows.length, page: 1, limit: 500 },
        });
      }),
      http.delete(`${API_ORIGIN}/api/salon/:slug/bookings/:id`, () => {
        rows = rows.map((row) => ({ ...row, status: 'COMPLETED' as const }));
        return HttpResponse.json(
          { status: 409, message: 'Booking cannot be cancelled' },
          { status: 409 }
        );
      })
    );

    await renderApp('/salon/acme/bookings');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancel Sooner cut' }));
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This booking can no longer be cancelled.'
    );
    expect(screen.getByRole('heading', { name: 'Cancel this booking?' })).toBeInTheDocument();
    expect(screen.queryByText('Booking cannot be cancelled')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Sooner cut' })).not.toBeInTheDocument();
  });

  it('hides cancel on cancelled, completed, and past bookings', async () => {
    mockBookings([cancelled, completed, pastPending]);

    await renderApp('/salon/acme/bookings');

    expect(await screen.findByText('Old cut')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cancel / })).not.toBeInTheDocument();
  });

  it('finds a booking with no professional by the any-professional label', async () => {
    mockBookings([
      sooner,
      booking({
        id: 'open',
        serviceName: 'Open cut',
        status: 'PENDING',
        scheduledAt: '2099-03-01T15:00:00.000Z',
        professionalId: null,
        professionalName: null,
      }),
    ]);

    await renderApp('/salon/acme/bookings');

    const openCard = (await screen.findByText('Open cut')).closest('article');
    expect(openCard?.querySelector('span')).toHaveClass('shrink-0', 'whitespace-nowrap');
    expect(openCard).toHaveTextContent('any professional');

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Search bookings'), 'any professional');

    expect(screen.getByText('Open cut')).toBeInTheDocument();
    expect(screen.queryByText('Sooner cut')).not.toBeInTheDocument();
  });

  it('centers the loading message', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/salon/:slug/bookings/my`, async () => {
        await delay('infinite');
        return HttpResponse.json({ data: { bookings: [], total: 0, page: 1, limit: 500 } });
      })
    );

    await renderApp('/salon/acme/bookings');

    expect(await screen.findByText('Loading bookings...')).toHaveClass(
      'w-full',
      'text-center',
      'italic'
    );
  });

  it('redirects the salon index to bookings and the user index to profile', async () => {
    const home = await renderApp('/salon/acme');
    expect(await screen.findByRole('heading', { name: 'Your bookings' })).toBeInTheDocument();
    expect(home.router.state.location.pathname).toBe('/salon/acme/bookings');
    home.unmount();

    const profile = await renderApp('/salon/acme/user');
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(profile.router.state.location.pathname).toBe('/salon/acme/user/profile');
  });

  it('sends a logged-out visitor to the salon login', async () => {
    resetSession();
    const { router } = await renderApp('/salon/acme/bookings');

    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/salon/acme/login');
  });
});

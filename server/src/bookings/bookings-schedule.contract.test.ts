/* eslint-disable @typescript-eslint/no-unsafe-argument */
import * as request from 'supertest';
import { INestApplication, HttpStatus, ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import configuration from '../config/configuration';
import { BookingsModule } from './bookings.module';
import { DatabaseService } from '../database/database.service';
import { ResponseTransformInterceptor } from '../common/interceptors/response-transform.interceptor';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CustomerContextGuard } from '../common/guards/customer-context.guard';
import { AuthenticatedUser } from '../common/types/auth.types';

describe('Booking schedule validation (Contract Tests)', () => {
  let app: INestApplication;
  let db: DatabaseService;

  let customer: { id: string; urlSlug: string };
  let otherCustomer: { id: string; urlSlug: string };
  let inactiveCustomer: { id: string; urlSlug: string };
  let branch: { id: string };
  let saoPauloBranch: { id: string };
  let otherBranch: { id: string };
  let service: { id: string; duration: number };
  let workingProfessional: { id: string };
  let lunchProfessional: { id: string };
  let unscheduledProfessional: { id: string };
  let saoPauloProfessional: { id: string };
  let user: { id: string };

  const adminToken = 'Bearer admin-token';
  const clientToken = 'Bearer client-token';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
        }),
        BookingsModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const http = context.switchToHttp().getRequest();
          const authHeader = http.headers.authorization as string | undefined;

          if (!authHeader) {
            return true;
          }

          if (authHeader.includes('admin-token')) {
            http.user = {
              userId: 'admin-user-id',
              email: 'admin@test.com',
              role: 'ADMIN',
              activeCustomerId: customer?.id,
              customerIds: [],
            } as AuthenticatedUser;
          } else if (authHeader.includes('client-token')) {
            http.user = {
              userId: user?.id,
              email: 'client@test.com',
              role: 'CLIENT',
              activeCustomerId: customer?.id,
              customerIds: [customer?.id],
            } as AuthenticatedUser;
          }

          return true;
        },
      })
      .overrideGuard(CustomerContextGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const http = context.switchToHttp().getRequest();
          const current = http.user as AuthenticatedUser | undefined;

          if (current && customer) {
            current.activeCustomerId = customer.id;
            current.activeCustomerSlug = customer.urlSlug;
          }

          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalInterceptors(new ResponseTransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    db = moduleFixture.get<DatabaseService>(DatabaseService);
    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await app.close();
  });

  async function setupTestData() {
    customer = await db.customer.create({
      data: {
        name: 'Schedule Customer',
        urlSlug: 'schedule-salon',
        currency: 'BRL',
        isActive: true,
      },
    });

    otherCustomer = await db.customer.create({
      data: {
        name: 'Other Salon',
        urlSlug: 'other-salon',
        currency: 'USD',
        isActive: true,
      },
    });

    inactiveCustomer = await db.customer.create({
      data: {
        name: 'Inactive Salon',
        urlSlug: 'inactive-salon',
        currency: 'USD',
        isActive: false,
      },
    });

    const country = await db.country.upsert({
      where: { code: 'BR' },
      update: {},
      create: {
        code: 'BR',
        name: 'Brazil',
        addressFormat: {},
      },
    });

    branch = await db.branch.create({
      data: {
        name: 'Schedule Branch',
        phone: '+5511999999999',
        countryCode: 'BR',
        street: 'Rua Um',
        city: 'Sao Paulo',
        stateProvince: 'SP',
        postalCode: '01000-000',
        formattedAddress: 'Rua Um, Sao Paulo, SP',
        timezone: 'UTC',
        countryId: country.id,
        customerId: customer.id,
      },
    });

    saoPauloBranch = await db.branch.create({
      data: {
        name: 'Sao Paulo Branch',
        phone: '+5511888888888',
        countryCode: 'BR',
        street: 'Rua Dois',
        city: 'Sao Paulo',
        stateProvince: 'SP',
        postalCode: '01000-001',
        formattedAddress: 'Rua Dois, Sao Paulo, SP',
        timezone: 'America/Sao_Paulo',
        countryId: country.id,
        customerId: customer.id,
      },
    });

    otherBranch = await db.branch.create({
      data: {
        name: 'Other Branch',
        phone: '+12125550100',
        countryCode: 'BR',
        street: 'Other St',
        city: 'New York',
        stateProvince: 'NY',
        postalCode: '10001',
        formattedAddress: 'Other St, New York, NY',
        timezone: 'America/New_York',
        countryId: country.id,
        customerId: otherCustomer.id,
      },
    });

    for (const branchId of [branch.id, saoPauloBranch.id]) {
      for (let day = 0; day <= 6; day += 1) {
        await db.branchSchedule.create({
          data: {
            branchId,
            dayOfWeek: day,
            startTime: '09:00',
            endTime: '17:00',
            isClosed: day === 0,
          },
        });
      }
    }

    service = await db.service.create({
      data: {
        name: 'Schedule Cut',
        description: 'Cut',
        duration: 30,
        isActive: true,
        customerId: customer.id,
      },
    });

    await db.servicePricing.create({
      data: { serviceId: service.id, branchId: branch.id, price: 40 },
    });
    await db.servicePricing.create({
      data: { serviceId: service.id, branchId: saoPauloBranch.id, price: 40 },
    });

    workingProfessional = await createProfessional('Working', branch.id, false);
    lunchProfessional = await createProfessional('Lunch', branch.id, true);
    unscheduledProfessional = await db.professional.create({
      data: {
        name: 'Unscheduled',
        isActive: true,
        customerId: customer.id,
      },
    });
    await db.professionalBranch.create({
      data: {
        professionalId: unscheduledProfessional.id,
        branchId: branch.id,
      },
    });
    saoPauloProfessional = await createProfessional(
      'Sao Paulo Pro',
      saoPauloBranch.id,
      false,
    );

    user = await db.user.create({
      data: {
        email: 'schedule-client@test.com',
        name: 'Schedule Client',
        password: 'hashed_password',
        role: 'CLIENT',
      },
    });
  }

  async function createProfessional(
    name: string,
    branchId: string,
    withLunchBreak: boolean,
  ): Promise<{ id: string }> {
    const professional = await db.professional.create({
      data: {
        name,
        isActive: true,
        customerId: customer.id,
      },
    });

    for (let day = 0; day <= 6; day += 1) {
      await db.professionalSchedule.create({
        data: {
          professionalId: professional.id,
          dayOfWeek: day,
          startTime: '09:00',
          endTime: '17:00',
          isClosed: day === 0,
          breakStartTime: withLunchBreak ? '12:00' : null,
          breakEndTime: withLunchBreak ? '13:00' : null,
        },
      });
    }

    await db.professionalBranch.create({
      data: { professionalId: professional.id, branchId },
    });

    return professional;
  }

  async function cleanupTestData() {
    const customerIds = [customer.id, otherCustomer.id, inactiveCustomer.id];
    await db.booking.deleteMany({ where: { customerId: { in: customerIds } } });
    await db.professionalSchedule.deleteMany({
      where: { professional: { customerId: customer.id } },
    });
    await db.branchSchedule.deleteMany({
      where: {
        branchId: { in: [branch.id, saoPauloBranch.id, otherBranch.id] },
      },
    });
    await db.professionalBranch.deleteMany({
      where: {
        branchId: { in: [branch.id, saoPauloBranch.id, otherBranch.id] },
      },
    });
    await db.servicePricing.deleteMany({ where: { serviceId: service.id } });
    await db.service.deleteMany({ where: { customerId: { in: customerIds } } });
    await db.professional.deleteMany({
      where: { customerId: { in: customerIds } },
    });
    await db.branch.deleteMany({
      where: { id: { in: [branch.id, saoPauloBranch.id, otherBranch.id] } },
    });
    await db.user.deleteMany({ where: { id: user.id } });
    await db.customer.deleteMany({ where: { id: { in: customerIds } } });
  }

  function nextUtcSlot(weekday: number, hours: number, minutes = 0): Date {
    const date = new Date();
    date.setUTCHours(hours, minutes, 0, 0);
    if (date.getTime() <= Date.now()) {
      date.setUTCDate(date.getUTCDate() + 1);
    }
    while (date.getUTCDay() !== weekday) {
      date.setUTCDate(date.getUTCDate() + 1);
    }
    return date;
  }

  async function bookingCount(): Promise<number> {
    return db.booking.count({ where: { customerId: customer.id } });
  }

  function createPayload(scheduledAt: Date, professionalId: string | null) {
    return {
      branchId: branch.id,
      serviceId: service.id,
      professionalId,
      scheduledAt: scheduledAt.toISOString(),
    };
  }

  describe('POST /api/salon/:slug/bookings', () => {
    it('rejects a closed Sunday and keeps no booking', async () => {
      const before = await bookingCount();

      await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send(createPayload(nextUtcSlot(0, 10), workingProfessional.id))
        .expect(HttpStatus.BAD_REQUEST);

      expect(await bookingCount()).toBe(before);
    });

    it('rejects a time before the branch opens', async () => {
      const before = await bookingCount();

      await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send(createPayload(nextUtcSlot(1, 8), workingProfessional.id))
        .expect(HttpStatus.BAD_REQUEST);

      expect(await bookingCount()).toBe(before);
    });

    it('rejects a professional lunch break and a professional with no schedule', async () => {
      const before = await bookingCount();

      await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send(createPayload(nextUtcSlot(1, 12), lunchProfessional.id))
        .expect(HttpStatus.CONFLICT);

      await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send(createPayload(nextUtcSlot(1, 10), unscheduledProfessional.id))
        .expect(HttpStatus.CONFLICT);

      expect(await bookingCount()).toBe(before);
    });

    it('auto-assigns the professional who is working through lunch', async () => {
      const response = await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send(createPayload(nextUtcSlot(2, 12), null))
        .expect(HttpStatus.CREATED);

      expect(response.body.data.professionalId).toBe(workingProfessional.id);
      expect(response.body.data.status).toBe('PENDING');

      await db.booking.delete({ where: { id: response.body.data.id } });
    });

    it('reads the branch timezone when deciding if the slot is open', async () => {
      const openInSaoPaulo = nextUtcSlot(3, 13);
      const beforeOpeningInSaoPaulo = nextUtcSlot(3, 11);

      const created = await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send({
          branchId: saoPauloBranch.id,
          serviceId: service.id,
          professionalId: saoPauloProfessional.id,
          scheduledAt: openInSaoPaulo.toISOString(),
        })
        .expect(HttpStatus.CREATED);

      await request(app.getHttpServer())
        .post(`/salon/${customer.urlSlug}/bookings`)
        .set('Authorization', clientToken)
        .send({
          branchId: saoPauloBranch.id,
          serviceId: service.id,
          professionalId: saoPauloProfessional.id,
          scheduledAt: beforeOpeningInSaoPaulo.toISOString(),
        })
        .expect(HttpStatus.BAD_REQUEST);

      await db.booking.delete({ where: { id: created.body.data.id } });
    });
  });

  describe('POST /api/bookings and PATCH /api/bookings/:id', () => {
    it('rejects an admin create on Sunday', async () => {
      const before = await bookingCount();

      await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', adminToken)
        .send({
          ...createPayload(nextUtcSlot(0, 11), workingProfessional.id),
          userId: user.id,
        })
        .expect(HttpStatus.BAD_REQUEST);

      expect(await bookingCount()).toBe(before);
    });

    it('keeps the original time when a reschedule falls outside the scale', async () => {
      const original = nextUtcSlot(4, 10);
      const created = await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', adminToken)
        .send({
          ...createPayload(original, workingProfessional.id),
          userId: user.id,
        })
        .expect(HttpStatus.CREATED);

      await request(app.getHttpServer())
        .patch(`/bookings/${created.body.data.id}`)
        .set('Authorization', adminToken)
        .send({ scheduledAt: nextUtcSlot(0, 10).toISOString() })
        .expect(HttpStatus.BAD_REQUEST);

      const stored = await db.booking.findUnique({
        where: { id: created.body.data.id },
      });
      expect(stored?.scheduledAt.toISOString()).toBe(original.toISOString());

      await db.booking.delete({ where: { id: created.body.data.id } });
    });
  });

  describe('GET /api/salon/:slug/availability', () => {
    it('returns 404 for another salon branch, an unknown slug, and an inactive salon', async () => {
      const date = nextUtcSlot(1, 10).toISOString().slice(0, 10);

      await request(app.getHttpServer())
        .get(`/salon/${customer.urlSlug}/availability`)
        .query({
          branchId: otherBranch.id,
          serviceId: service.id,
          date,
        })
        .expect(HttpStatus.NOT_FOUND);

      await request(app.getHttpServer())
        .get('/salon/missing-salon/availability')
        .query({
          branchId: branch.id,
          serviceId: service.id,
          date,
        })
        .expect(HttpStatus.NOT_FOUND);

      await request(app.getHttpServer())
        .get(`/salon/${inactiveCustomer.urlSlug}/availability`)
        .query({
          branchId: branch.id,
          serviceId: service.id,
          date,
        })
        .expect(HttpStatus.NOT_FOUND);
    });
  });
});

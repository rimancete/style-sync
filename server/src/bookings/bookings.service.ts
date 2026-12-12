import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { CreateCustomerBookingDto } from './dto/create-customer-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { BookingResponseDto } from './dto/booking-response.dto';
import { BookingsListResponseDto } from './dto/bookings-list-response.dto';
import {
  AvailabilityResponseDto,
  TimeSlotDto,
} from './dto/availability-response.dto';
import { BookingEntity } from './entities/booking.entity';
import { BookingStatus } from '@prisma/client';
import { SchedulesService } from '../schedules/schedules.service';
import { randomUUID } from 'crypto';
import { format } from 'date-fns';
import { TZDate, tzOffset } from '@date-fns/tz';
import {
  BRANCH_CLOSED_MESSAGE,
  evaluateSlot,
  intervalsOverlap,
  PROFESSIONAL_UNAVAILABLE_MESSAGE,
  type SlotBooking,
  type SlotRejection,
} from './slot-schedule';

@Injectable()
export class BookingsService {
  // Default operating hours for v1 (09:00-18:00)
  private readonly DEFAULT_START_HOUR = 9;
  private readonly DEFAULT_END_HOUR = 18;
  private readonly SLOT_INTERVAL_MINUTES = 30;

  constructor(
    private readonly db: DatabaseService,
    private readonly schedulesService: SchedulesService,
  ) {}

  /**
   * Find all bookings (admin operation, cross-customer)
   * @param page - Page number (default: 1)
   * @param limit - Items per page (default: 500)
   * @param status - Filter by booking status (optional)
   */
  async findAll(
    page = 1,
    limit = 500,
    status?: BookingStatus,
  ): Promise<BookingsListResponseDto> {
    const skip = (page - 1) * limit;

    const whereClause = status ? { status } : {};

    const [bookings, total] = await Promise.all([
      this.db.booking.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'desc' },
        include: {
          user: true,
          customer: true,
          branch: true,
          service: true,
          professional: true,
        },
      }),
      this.db.booking.count({ where: whereClause }),
    ]);

    return {
      bookings: BookingEntity.fromPrismaList(bookings),
      total,
      page,
      limit,
    };
  }

  /**
   * Find all bookings for a specific customer
   * @param customerId - Customer ID to filter by
   * @param page - Page number (default: 1)
   * @param limit - Items per page (default: 500)
   * @param status - Filter by booking status (optional)
   */
  async findByCustomer(
    customerId: string,
    page = 1,
    limit = 500,
    status?: BookingStatus,
  ): Promise<BookingsListResponseDto> {
    const skip = (page - 1) * limit;

    const whereClause = status ? { customerId, status } : { customerId };

    const [bookings, total] = await Promise.all([
      this.db.booking.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'desc' },
        include: {
          user: true,
          customer: true,
          branch: true,
          service: true,
          professional: true,
        },
      }),
      this.db.booking.count({ where: whereClause }),
    ]);

    return {
      bookings: BookingEntity.fromPrismaList(bookings),
      total,
      page,
      limit,
    };
  }

  /**
   * Find all bookings for a specific user
   * @param userId - User ID to filter by
   * @param customerId - Optional customer ID for scoping
   * @param page - Page number (default: 1)
   * @param limit - Items per page (default: 500)
   */
  async findByUser(
    userId: string,
    customerId?: string,
    page = 1,
    limit = 500,
  ): Promise<BookingsListResponseDto> {
    const skip = (page - 1) * limit;

    const whereClause = customerId ? { userId, customerId } : { userId };

    const [bookings, total] = await Promise.all([
      this.db.booking.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'desc' },
        include: {
          user: true,
          customer: true,
          branch: true,
          service: true,
          professional: true,
        },
      }),
      this.db.booking.count({ where: whereClause }),
    ]);

    return {
      bookings: BookingEntity.fromPrismaList(bookings),
      total,
      page,
      limit,
    };
  }

  /**
   * Find a single booking by ID
   * @param id - Booking ID
   * @param customerId - Optional customer ID for scoping
   */
  async findOne(id: string, customerId?: string): Promise<BookingResponseDto> {
    const whereClause = customerId ? { id, customerId } : { id };

    const booking = await this.db.booking.findFirst({
      where: whereClause,
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    return BookingEntity.fromPrisma(booking);
  }

  /**
   * Create a new booking (admin operation with userId)
   * @param createBookingDto - Booking creation data
   */
  async create(
    createBookingDto: CreateBookingDto,
  ): Promise<BookingResponseDto> {
    // Validate scheduledAt is in the future
    const scheduledAt = new Date(createBookingDto.scheduledAt);
    if (scheduledAt <= new Date()) {
      throw new BadRequestException('Scheduled time must be in the future');
    }

    // Validate and get all entities
    const { service, professional, customerId } =
      await this.validateBookingEntities(
        createBookingDto.branchId,
        createBookingDto.serviceId,
        createBookingDto.professionalId,
        createBookingDto.userId,
      );

    const assignedProfessionalId = await this.resolveProfessional(
      professional?.id ?? null,
      createBookingDto.branchId,
      createBookingDto.serviceId,
      scheduledAt,
      service.duration,
    );

    // Calculate price from ServicePricing
    const totalPrice = await this.calculatePrice(
      createBookingDto.serviceId,
      createBookingDto.branchId,
    );

    // Create booking
    const booking = await this.db.booking.create({
      data: {
        userId: createBookingDto.userId,
        customerId,
        branchId: createBookingDto.branchId,
        serviceId: createBookingDto.serviceId,
        professionalId: assignedProfessionalId,
        scheduledAt,
        totalPrice,
        status: BookingStatus.PENDING,
        confirmationToken: randomUUID(),
      },
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    return BookingEntity.fromPrisma(booking);
  }

  /**
   * Create a new booking for a specific customer (customer-scoped operation)
   * @param createCustomerBookingDto - Booking creation data
   * @param userId - User ID from JWT context
   * @param customerId - Customer ID from URL context
   */
  async createForCustomer(
    createCustomerBookingDto: CreateCustomerBookingDto,
    userId: string,
    customerId: string,
  ): Promise<BookingResponseDto> {
    // Validate scheduledAt is in the future
    const scheduledAt = new Date(createCustomerBookingDto.scheduledAt);
    if (scheduledAt <= new Date()) {
      throw new BadRequestException('Scheduled time must be in the future');
    }

    // Validate and get all entities belong to same customer
    const { service, professional } = await this.validateBookingEntities(
      createCustomerBookingDto.branchId,
      createCustomerBookingDto.serviceId,
      createCustomerBookingDto.professionalId,
      userId,
      customerId,
    );

    // Validate user doesn't have overlapping bookings
    await this.validateUserNoConflict(userId, scheduledAt, service.duration);

    const assignedProfessionalId = await this.resolveProfessional(
      professional?.id ?? null,
      createCustomerBookingDto.branchId,
      createCustomerBookingDto.serviceId,
      scheduledAt,
      service.duration,
    );

    // Calculate price from ServicePricing
    const totalPrice = await this.calculatePrice(
      createCustomerBookingDto.serviceId,
      createCustomerBookingDto.branchId,
    );

    // Create booking
    const booking = await this.db.booking.create({
      data: {
        userId,
        customerId,
        branchId: createCustomerBookingDto.branchId,
        serviceId: createCustomerBookingDto.serviceId,
        professionalId: assignedProfessionalId,
        scheduledAt,
        totalPrice,
        status: BookingStatus.PENDING,
        confirmationToken: randomUUID(),
      },
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    return BookingEntity.fromPrisma(booking);
  }

  /**
   * Update a booking
   * @param id - Booking ID
   * @param updateBookingDto - Booking update data
   * @param customerId - Optional customer ID for scoping
   */
  async update(
    id: string,
    updateBookingDto: UpdateBookingDto,
    customerId?: string,
  ): Promise<BookingResponseDto> {
    // Verify booking exists
    const existingBooking = await this.findOne(id, customerId);

    const updateData: Record<string, unknown> = {};

    // Handle status change
    if (updateBookingDto.status) {
      updateData.status = updateBookingDto.status;
    }

    const timeChanges = updateBookingDto.scheduledAt !== undefined;
    const professionalChanges = updateBookingDto.professionalId !== undefined;

    if (timeChanges || professionalChanges) {
      const scheduledAt = timeChanges
        ? new Date(updateBookingDto.scheduledAt as string)
        : new Date(existingBooking.scheduledAt);

      if (scheduledAt <= new Date()) {
        throw new BadRequestException('Scheduled time must be in the future');
      }

      const service = await this.db.service.findUnique({
        where: { id: existingBooking.serviceId },
      });

      if (!service) {
        throw new NotFoundException('Service not found');
      }

      let professionalId = professionalChanges
        ? updateBookingDto.professionalId
        : existingBooking.professionalId;

      if (professionalId) {
        if (professionalChanges) {
          const professional = await this.db.professional.findFirst({
            where: {
              id: professionalId,
              isActive: true,
              branches: {
                some: {
                  branchId: existingBooking.branchId,
                },
              },
            },
          });

          if (!professional) {
            throw new NotFoundException(
              'Professional not found or not available at this branch',
            );
          }
        }

        await this.assertSlotBookable({
          branchId: existingBooking.branchId,
          professionalId,
          scheduledAt,
          durationMinutes: service.duration,
          excludeBookingId: id,
        });
      } else {
        professionalId = await this.findAvailableProfessional(
          existingBooking.branchId,
          existingBooking.serviceId,
          scheduledAt,
          id,
        );
      }

      if (timeChanges) {
        updateData.scheduledAt = scheduledAt;
      }
      if (
        professionalChanges ||
        professionalId !== existingBooking.professionalId
      ) {
        updateData.professionalId = professionalId;
      }
    }

    const whereClause = customerId ? { id, customerId } : { id };

    const booking = await this.db.booking.update({
      where: whereClause,
      data: updateData,
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    return BookingEntity.fromPrisma(booking);
  }

  /**
   * Update booking for customer-scoped endpoint with role-based restrictions
   * @param id - Booking ID
   * @param updateBookingDto - Update data
   * @param customerId - Customer ID for scoping
   * @param userId - User ID making the request
   * @param userRole - Role of the user (ADMIN, STAFF, CLIENT)
   */
  async updateForCustomer(
    id: string,
    updateBookingDto: UpdateBookingDto,
    customerId: string,
    userId: string,
    userRole: string,
  ): Promise<BookingResponseDto> {
    // Get existing booking to check ownership
    const existingBooking = await this.findOne(id, customerId);

    // If user is CLIENT, enforce restrictions
    if (userRole === 'CLIENT') {
      // Clients can only update their own bookings
      if (existingBooking.userId !== userId) {
        throw new ForbiddenException('You can only update your own bookings');
      }

      // Clients cannot change booking status
      if (updateBookingDto.status) {
        throw new ForbiddenException(
          'Clients cannot change booking status. Contact staff to modify status.',
        );
      }
    }

    // Proceed with normal update
    return this.update(id, updateBookingDto, customerId);
  }

  /**
   * Cancel a booking for its owner. Another user's booking in the same salon
   * is reported as missing so the id cannot be used to probe ownership.
   * @param id - Booking ID
   * @param customerId - Customer the request is scoped to
   * @param userId - Authenticated user who must own the booking
   */
  async cancelForCustomer(
    id: string,
    customerId: string,
    userId: string,
  ): Promise<void> {
    const booking = await this.db.booking.findFirst({
      where: { id, customerId },
    });

    if (booking?.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }

    const isCancellableStatus =
      booking.status === BookingStatus.PENDING ||
      booking.status === BookingStatus.CONFIRMED;
    const isFuture = booking.scheduledAt.getTime() > Date.now();

    if (!isCancellableStatus || !isFuture) {
      throw new ConflictException('Booking cannot be cancelled');
    }

    await this.db.booking.update({
      where: { id, customerId },
      data: { status: BookingStatus.CANCELLED },
    });
  }

  /**
   * Cancel a booking (soft delete via status change)
   * @param id - Booking ID
   * @param customerId - Optional customer ID for scoping
   */
  async cancel(id: string, customerId?: string): Promise<void> {
    // Verify booking exists
    await this.findOne(id, customerId);

    const whereClause = customerId ? { id, customerId } : { id };

    await this.db.booking.update({
      where: whereClause,
      data: {
        status: BookingStatus.CANCELLED,
      },
    });
  }

  /**
   * Get booking by confirmation token
   */
  async getBookingByToken(
    token: string,
    customerSlug: string,
  ): Promise<BookingResponseDto> {
    const booking = await this.db.booking.findUnique({
      where: { confirmationToken: token },
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Invalid confirmation token');
    }

    if (booking.customer.urlSlug !== customerSlug) {
      throw new NotFoundException('Booking not found for this customer');
    }

    return BookingEntity.fromPrisma(booking);
  }

  /**
   * Confirm booking by token
   */
  async confirmBooking(
    token: string,
    customerSlug: string,
  ): Promise<BookingResponseDto> {
    const booking = await this.db.booking.findUnique({
      where: { confirmationToken: token },
      include: { customer: true, service: true },
    });

    if (!booking) {
      throw new NotFoundException('Invalid confirmation token');
    }

    if (booking.customer.urlSlug !== customerSlug) {
      throw new NotFoundException('Booking not found for this customer');
    }

    if (booking.status !== BookingStatus.PENDING) {
      throw new ConflictException(`Booking is already ${booking.status}`);
    }

    // IMPORTANT: Re-validate availability before confirming to prevent race conditions
    // This ensures that if two bookings were created for the same slot,
    // only the first one to be confirmed will succeed

    // 1. Check professional availability
    if (booking.professionalId) {
      await this.validateNoConflict(
        booking.professionalId,
        booking.scheduledAt,
        booking.service.duration,
        booking.id, // Exclude this booking from conflict check
      );
    }

    // 2. Check user availability (prevent double booking for same user)
    await this.validateUserNoConflict(
      booking.userId,
      booking.scheduledAt,
      booking.service.duration,
      booking.id, // Exclude this booking
    );

    const updatedBooking = await this.db.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CONFIRMED },
      include: {
        user: true,
        customer: true,
        branch: true,
        service: true,
        professional: true,
      },
    });

    return BookingEntity.fromPrisma(updatedBooking);
  }

  /**
   * Cancel booking by token
   */
  async cancelBookingByToken(
    token: string,
    customerSlug: string,
  ): Promise<void> {
    const booking = await this.db.booking.findUnique({
      where: { confirmationToken: token },
      include: { customer: true },
    });

    if (!booking) {
      throw new NotFoundException('Invalid confirmation token');
    }

    if (booking.customer.urlSlug !== customerSlug) {
      throw new NotFoundException('Booking not found for this customer');
    }

    if (
      booking.status !== BookingStatus.PENDING &&
      booking.status !== BookingStatus.CONFIRMED
    ) {
      throw new ConflictException(`Booking is already ${booking.status}`);
    }

    await this.db.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CANCELLED },
    });
  }

  /**
   * Check availability and generate time slots
   * @param query - Availability query parameters
   */
  async checkAvailability(
    customerSlug: string,
    query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    // Validate date format and that it's a valid date
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(query.date)) {
      throw new BadRequestException('Date must be in YYYY-MM-DD format');
    }

    const [year, month, day] = query.date.split('-').map(Number);
    const testDate = new Date(year, month - 1, day);
    if (
      isNaN(testDate.getTime()) ||
      testDate.getFullYear() !== year ||
      testDate.getMonth() !== month - 1 ||
      testDate.getDate() !== day
    ) {
      throw new BadRequestException('Invalid date provided');
    }

    const customer = await this.db.customer.findUnique({
      where: { urlSlug: customerSlug },
    });

    if (!customer) {
      throw new NotFoundException(
        `Customer with URL slug '${customerSlug}' not found`,
      );
    }

    if (!customer.isActive) {
      throw new NotFoundException(
        `Customer with URL slug '${customerSlug}' is not active`,
      );
    }

    const branch = await this.db.branch.findUnique({
      where: { id: query.branchId, deletedAt: null },
    });

    if (branch?.customerId !== customer.id) {
      throw new NotFoundException(`Branch with ID ${query.branchId} not found`);
    }

    const service = await this.db.service.findUnique({
      where: { id: query.serviceId, isActive: true },
    });

    if (!service) {
      throw new NotFoundException(
        `Service with ID ${query.serviceId} not found`,
      );
    }

    // Validate entities belong to same customer
    if (branch.customerId !== service.customerId) {
      throw new BadRequestException(
        'Branch and service do not belong to the same customer',
      );
    }

    // Generate time slots
    const availableSlots = await this.generateTimeSlots(
      query.branchId,
      query.serviceId,
      query.date,
      service.duration,
      query.professionalId,
    );

    return {
      date: query.date,
      branch: {
        id: branch.id,
        name: branch.name,
      },
      service: {
        id: service.id,
        name: service.name,
        duration: service.duration,
      },
      availableSlots,
    };
  }

  /**
   * HELPER: Generate available time slots for a given date
   *
   * ✅ TIMEZONE SUPPORT: This implementation uses the branch's configured timezone
   * for slot generation while maintaining UTC for database comparisons.
   *
   * @param branchId - Branch ID
   * @param serviceId - Service ID
   * @param date - Date in YYYY-MM-DD format (interpreted in branch timezone)
   * @param duration - Service duration in minutes
   * @param professionalId - Optional professional ID for specific professional
   * @returns Array of time slots with timezone information
   */
  private async generateTimeSlots(
    branchId: string,
    serviceId: string,
    date: string,
    duration: number,
    professionalId?: string,
  ): Promise<TimeSlotDto[]> {
    const slots: TimeSlotDto[] = [];

    // 1. Get branch timezone from database
    const branch = await this.db.branch.findUnique({
      where: { id: branchId },
      select: { timezone: true },
    });

    if (!branch) {
      throw new NotFoundException(`Branch with ID ${branchId} not found`);
    }

    const branchTimezone = branch.timezone; // e.g., 'America/Sao_Paulo'

    // 2. Parse date string in branch timezone
    const [year, month, day] = date.split('-').map(Number);

    // Create a date in the branch timezone at midnight
    const targetDate = new TZDate(year, month - 1, day, branchTimezone);
    const dayOfWeek = targetDate.getDay(); // 0-6 (Sunday-Saturday)

    // Calculate UTC offset for this date using tzOffset (handles DST automatically)
    const offsetMinutes = tzOffset(branchTimezone, targetDate);
    const offsetHours = Math.floor(Math.abs(offsetMinutes) / 60);
    const offsetMins = Math.abs(offsetMinutes) % 60;
    const offsetSign = offsetMinutes >= 0 ? '+' : '-';
    const utcOffset = `${offsetSign}${offsetHours.toString().padStart(2, '0')}:${offsetMins.toString().padStart(2, '0')}`;

    // 3. Get Branch Schedule
    const branchSchedule = await this.schedulesService.getBranchScheduleForDay(
      branchId,
      dayOfWeek,
    );

    // If branch is closed or no schedule defined, return empty
    if (!branchSchedule || branchSchedule.isClosed) {
      return [];
    }

    // Parse branch hours
    const [branchStartHour, branchStartMinute] = branchSchedule.startTime
      .split(':')
      .map(Number);
    const [branchEndHour, branchEndMinute] = branchSchedule.endTime
      .split(':')
      .map(Number);

    const branchStartMinutes = branchStartHour * 60 + branchStartMinute;
    const branchEndMinutes = branchEndHour * 60 + branchEndMinute;

    // 4. Get Professionals
    let professionals: { id: string }[];
    if (professionalId) {
      // Check specific professional
      const prof = await this.db.professional.findFirst({
        where: {
          id: professionalId,
          isActive: true,
          branches: {
            some: {
              branchId,
            },
          },
        },
      });

      if (!prof) {
        throw new NotFoundException(
          'Professional not found or not available at this branch',
        );
      }

      professionals = [{ id: prof.id }];
    } else {
      // Get all active professionals at this branch
      const professionalBranches = await this.db.professionalBranch.findMany({
        where: {
          branchId,
          professional: {
            isActive: true,
          },
        },
        include: {
          professional: true,
        },
      });

      professionals = professionalBranches.map(pb => ({
        id: pb.professional.id,
      }));
    }

    // 5. Get Professional Schedules
    const professionalSchedules = await Promise.all(
      professionals.map(async p => {
        const schedule =
          await this.schedulesService.getProfessionalScheduleForDay(
            p.id,
            dayOfWeek,
          );
        return {
          professionalId: p.id,
          schedule,
        };
      }),
    );

    // 6. Get Existing Bookings
    // Create start and end of day in branch timezone
    // TZDate will automatically convert to UTC internally for database comparison
    const startOfDayInBranchTZ = new TZDate(
      year,
      month - 1,
      day,
      0,
      0,
      0,
      branchTimezone,
    );
    const endOfDayInBranchTZ = new TZDate(
      year,
      month - 1,
      day,
      23,
      59,
      59,
      branchTimezone,
    );

    const bookings = await this.db.booking.findMany({
      where: {
        branchId,
        scheduledAt: {
          gte: startOfDayInBranchTZ,
          lte: endOfDayInBranchTZ,
        },
        status: {
          in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
        },
        professionalId: {
          in: professionals.map(p => p.id),
        },
      },
      include: {
        service: true,
      },
    });

    const slotBookings: SlotBooking[] = bookings.map(booking => ({
      id: booking.id,
      professionalId: booking.professionalId,
      scheduledAt: booking.scheduledAt,
      durationMinutes: booking.service.duration,
    }));

    // 7. Generate Slots
    // Iterate from branch start to branch end
    for (
      let currentMinutes = branchStartMinutes;
      currentMinutes < branchEndMinutes;
      currentMinutes += this.SLOT_INTERVAL_MINUTES
    ) {
      // Calculate slot time in branch timezone
      const hour = Math.floor(currentMinutes / 60);
      const minute = currentMinutes % 60;

      // Create slot time in branch timezone
      const slotTimeInBranchTZ = new TZDate(
        year,
        month - 1,
        day,
        hour,
        minute,
        0,
        branchTimezone,
      );

      const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;

      const isoTimestamp = format(
        slotTimeInBranchTZ,
        "yyyy-MM-dd'T'HH:mm:ssxxx",
      );

      let anyAvailable = false;
      let availableProfessionalId: string | undefined;
      let blockedByBranch = false;

      for (const p of professionals) {
        const pSchedule = professionalSchedules.find(
          ps => ps.professionalId === p.id,
        )?.schedule;

        const rejection = evaluateSlot({
          branchSchedule,
          professionalSchedule: pSchedule ?? null,
          startMinutes: currentMinutes,
          durationMinutes: duration,
          slotStart: slotTimeInBranchTZ,
          professionalId: p.id,
          bookings: slotBookings,
        });

        if (
          rejection === 'branch_closed' ||
          rejection === 'outside_branch_hours'
        ) {
          blockedByBranch = true;
          break;
        }

        if (!rejection) {
          anyAvailable = true;
          availableProfessionalId = p.id;
          break;
        }
      }

      if (blockedByBranch) {
        continue;
      }

      slots.push({
        time: timeString,
        available: anyAvailable,
        professionalId: professionalId || availableProfessionalId,
        timezone: branchTimezone,
        utcOffset: utcOffset,
        isoTimestamp: isoTimestamp,
      });
    }

    return slots;
  }

  /**
   * Assigns an explicit professional or the first active professional at the branch who can take the slot.
   */
  private async resolveProfessional(
    professionalId: string | null,
    branchId: string,
    serviceId: string,
    scheduledAt: Date,
    durationMinutes: number,
    excludeBookingId?: string,
  ): Promise<string> {
    if (!professionalId) {
      return this.findAvailableProfessional(
        branchId,
        serviceId,
        scheduledAt,
        excludeBookingId,
      );
    }

    await this.assertSlotBookable({
      branchId,
      professionalId,
      scheduledAt,
      durationMinutes,
      excludeBookingId,
    });

    return professionalId;
  }

  /**
   * Finds the first active professional at the branch who is working and free.
   * Branch-closed and outside-hours results are 400. Nobody working is 409.
   */
  async findAvailableProfessional(
    branchId: string,
    serviceId: string,
    scheduledAt: Date,
    excludeBookingId?: string,
  ): Promise<string> {
    const service = await this.db.service.findUnique({
      where: { id: serviceId },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    const professionalBranches = await this.db.professionalBranch.findMany({
      where: {
        branchId,
        professional: {
          isActive: true,
        },
      },
      include: {
        professional: true,
      },
    });

    if (professionalBranches.length === 0) {
      throw new NotFoundException('No professionals available at this branch');
    }

    let branchRejection: SlotRejection | null = null;

    for (const pb of professionalBranches) {
      const rejection = await this.evaluatePersistedSlot({
        branchId,
        professionalId: pb.professional.id,
        scheduledAt,
        durationMinutes: service.duration,
        excludeBookingId,
      });

      if (!rejection) {
        return pb.professional.id;
      }

      if (
        rejection === 'branch_closed' ||
        rejection === 'outside_branch_hours'
      ) {
        branchRejection = rejection;
      }
    }

    if (branchRejection) {
      throw new BadRequestException(BRANCH_CLOSED_MESSAGE);
    }

    throw new ConflictException(
      'No professionals available at the requested time',
    );
  }

  /**
   * Rejects a write when the slot falls outside the branch or professional schedule, or overlaps another booking.
   */
  private async assertSlotBookable(input: {
    branchId: string;
    professionalId: string;
    scheduledAt: Date;
    durationMinutes: number;
    excludeBookingId?: string;
  }): Promise<void> {
    const rejection = await this.evaluatePersistedSlot(input);

    if (!rejection) {
      return;
    }

    if (rejection === 'branch_closed' || rejection === 'outside_branch_hours') {
      throw new BadRequestException(BRANCH_CLOSED_MESSAGE);
    }

    throw new ConflictException(PROFESSIONAL_UNAVAILABLE_MESSAGE);
  }

  private async evaluatePersistedSlot(input: {
    branchId: string;
    professionalId: string;
    scheduledAt: Date;
    durationMinutes: number;
    excludeBookingId?: string;
  }): Promise<SlotRejection | null> {
    const branch = await this.db.branch.findUnique({
      where: { id: input.branchId },
      select: { timezone: true },
    });

    if (!branch) {
      throw new NotFoundException(`Branch with ID ${input.branchId} not found`);
    }

    const zoned = new TZDate(input.scheduledAt.getTime(), branch.timezone);
    const startMinutes = zoned.getHours() * 60 + zoned.getMinutes();

    const [branchSchedule, professionalSchedule, bookings] = await Promise.all([
      this.schedulesService.getBranchScheduleForDay(
        input.branchId,
        zoned.getDay(),
      ),
      this.schedulesService.getProfessionalScheduleForDay(
        input.professionalId,
        zoned.getDay(),
      ),
      this.db.booking.findMany({
        where: {
          professionalId: input.professionalId,
          id: input.excludeBookingId
            ? { not: input.excludeBookingId }
            : undefined,
          status: {
            in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
          },
        },
        include: {
          service: true,
        },
      }),
    ]);

    return evaluateSlot({
      branchSchedule,
      professionalSchedule,
      startMinutes,
      durationMinutes: input.durationMinutes,
      slotStart: input.scheduledAt,
      professionalId: input.professionalId,
      excludeBookingId: input.excludeBookingId,
      bookings: bookings.map(booking => ({
        id: booking.id,
        professionalId: booking.professionalId,
        scheduledAt: booking.scheduledAt,
        durationMinutes: booking.service.duration,
      })),
    });
  }

  /**
   * HELPER: Validate no scheduling conflict exists for the USER
   * @param userId - User ID
   * @param scheduledAt - Scheduled time
   * @param duration - Service duration in minutes
   * @param excludeBookingId - Optional booking ID to exclude (for updates)
   */
  private async validateUserNoConflict(
    userId: string,
    scheduledAt: Date,
    duration: number,
    excludeBookingId?: string,
  ): Promise<void> {
    const bookingEnd = new Date(scheduledAt.getTime() + duration * 60000);
    // Look back 24 hours to be safe and avoid scanning entire history
    const searchStart = new Date(scheduledAt.getTime() - 24 * 60 * 60 * 1000);

    // Find overlapping bookings for this USER
    const conflictingBookings = await this.db.booking.findMany({
      where: {
        userId,
        id: excludeBookingId ? { not: excludeBookingId } : undefined,
        status: {
          in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
        },
        scheduledAt: {
          gte: searchStart,
          lt: bookingEnd,
        },
      },
      include: {
        service: true,
      },
    });

    for (const booking of conflictingBookings) {
      const existingStart = booking.scheduledAt;
      const existingEnd = new Date(
        existingStart.getTime() + booking.service.duration * 60000,
      );

      // Check for overlap
      if (scheduledAt < existingEnd && bookingEnd > existingStart) {
        throw new ConflictException('You already have a booking at this time');
      }
    }
  }

  /**
   * HELPER: Validate all booking entities exist and belong to same customer
   * @param branchId - Branch ID
   * @param serviceId - Service ID
   * @param professionalId - Professional ID (optional)
   * @param userId - User ID
   * @param expectedCustomerId - Expected customer ID (for customer-scoped operations)
   * @returns Validated entities and derived customerId
   */
  private async validateBookingEntities(
    branchId: string,
    serviceId: string,
    professionalId: string | null | undefined,
    userId: string,
    expectedCustomerId?: string,
  ): Promise<{
    branch: { id: string; customerId: string };
    service: { id: string; customerId: string; duration: number };
    professional: { id: string; customerId: string } | null;
    user: { id: string };
    customerId: string;
  }> {
    // Validate branch
    const branch = await this.db.branch.findUnique({
      where: { id: branchId, deletedAt: null },
    });

    if (!branch) {
      throw new NotFoundException(`Branch with ID ${branchId} not found`);
    }

    // Validate service
    const service = await this.db.service.findUnique({
      where: { id: serviceId, isActive: true },
    });

    if (!service) {
      throw new NotFoundException(`Service with ID ${serviceId} not found`);
    }

    // Validate user
    const user = await this.db.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // Check customer consistency early (before checking professional at branch)
    const customerId = branch.customerId;

    if (service.customerId !== customerId) {
      throw new BadRequestException(
        'Service does not belong to the same customer as branch',
      );
    }

    // Validate professional if specified (after customer check)
    let professional: { id: string; customerId: string } | null = null;
    if (professionalId) {
      const prof = await this.db.professional.findFirst({
        where: {
          id: professionalId,
          isActive: true,
        },
      });

      if (!prof) {
        throw new NotFoundException(
          `Professional with ID ${professionalId} not found`,
        );
      }

      // Check if professional belongs to same customer
      if (prof.customerId !== customerId) {
        throw new BadRequestException(
          'Professional does not belong to the same customer as branch',
        );
      }

      // Check if professional is available at the branch
      const professionalAtBranch = await this.db.professionalBranch.findFirst({
        where: {
          professionalId,
          branchId,
        },
      });

      if (!professionalAtBranch) {
        throw new BadRequestException(
          `Professional is not available at this branch`,
        );
      }

      professional = prof;
    }

    // If expected customer ID provided, validate match
    if (expectedCustomerId && customerId !== expectedCustomerId) {
      throw new BadRequestException(
        'Booking entities do not belong to the expected customer',
      );
    }

    return {
      branch,
      service,
      professional,
      user,
      customerId,
    };
  }

  /**
   * HELPER: Validate no scheduling conflict exists
   * @param professionalId - Professional ID
   * @param scheduledAt - Scheduled time
   * @param duration - Service duration in minutes
   * @param excludeBookingId - Optional booking ID to exclude (for updates)
   */
  private async validateNoConflict(
    professionalId: string,
    scheduledAt: Date,
    duration: number,
    excludeBookingId?: string,
  ): Promise<void> {
    const slotStartMs = scheduledAt.getTime();
    const slotEndMs = slotStartMs + duration * 60_000;

    const conflictingBookings = await this.db.booking.findMany({
      where: {
        professionalId,
        id: excludeBookingId ? { not: excludeBookingId } : undefined,
        status: {
          in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
        },
      },
      include: {
        service: true,
      },
    });

    for (const booking of conflictingBookings) {
      const bookingStartMs = booking.scheduledAt.getTime();
      const bookingEndMs = bookingStartMs + booking.service.duration * 60_000;

      if (
        intervalsOverlap(slotStartMs, slotEndMs, bookingStartMs, bookingEndMs)
      ) {
        throw new ConflictException(PROFESSIONAL_UNAVAILABLE_MESSAGE);
      }
    }
  }

  /**
   * HELPER: Calculate booking price from ServicePricing
   * @param serviceId - Service ID
   * @param branchId - Branch ID
   * @returns Price as Decimal
   */
  private async calculatePrice(
    serviceId: string,
    branchId: string,
  ): Promise<number> {
    const pricing = await this.db.servicePricing.findUnique({
      where: {
        serviceId_branchId: {
          serviceId,
          branchId,
        },
      },
    });

    if (!pricing) {
      throw new NotFoundException(
        `Pricing not found for service at this branch`,
      );
    }

    return pricing.price.toNumber();
  }
}

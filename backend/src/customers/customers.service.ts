import { Injectable, BadRequestException } from '@nestjs/common';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ContactsService } from '../contacts/contacts.service';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private contactsService: ContactsService, // Inject ContactsService
    private ledgerService: LedgerService,
  ) {}

  async create(createCustomerDto: CreateCustomerDto, userId: number) {
    // 1. Conditional Validation: Either Name or ContactId, SAME AS BEFORE
    if (!createCustomerDto.name && !createCustomerDto.contactId) {
      throw new BadRequestException(
        'Either Name or Contact ID is required to create a customer.',
      );
    }

    // 2. A customer with a valid 10-digit phone is always linked to a Contact (found by
    //    formatted phone, or created). Contacts are local only; the Android app writes them
    //    to the phone's contact book (MOB-10). No Google dependency any more. [BE-13]
    if (!createCustomerDto.contactId && createCustomerDto.phone) {
      // Throws BadRequest if not a valid 10-digit number
      const formattedPhone = this.contactsService.validateAndFormatPhone(
        createCustomerDto.phone,
      );
      createCustomerDto.phone = formattedPhone;
      const contact = await this.findOrCreateContactForPhone(
        userId,
        createCustomerDto.name || 'New Customer',
        formattedPhone,
      );
      createCustomerDto.contactId = contact.id;
    }

    // 3. Smart Selector Logic (Existing)
    if (createCustomerDto.contactId) {
      const existing = await this.prisma.customer.findFirst({
        where: {
          userId,
          contactId: createCustomerDto.contactId,
        },
      });
      if (existing) return existing;

      // If Name is missing but ContactId provided, resolve details from Contact
      if (!createCustomerDto.name) {
        const contact = await this.prisma.contact.findUnique({
          where: { id: createCustomerDto.contactId },
          include: { phones: true },
        });

        if (!contact) {
          throw new BadRequestException('Invalid Contact ID provided.');
        }
        // Populate DTO with Contact details
        createCustomerDto.name = contact.name;

        // Prioritize phones relation, fallback to legacy phone column
        const contactAny = contact as any;
        const primaryPhone =
          contactAny.phones && contactAny.phones.length > 0
            ? contactAny.phones[0].phone
            : contactAny.phone;
        createCustomerDto.phone =
          createCustomerDto.phone || primaryPhone || undefined;
      }
    }

    const customer = await this.prisma.customer.create({
      data: {
        name: createCustomerDto.name!, // Alert: We ensured it is set above or threw error.
        phone: createCustomerDto.phone,
        address: createCustomerDto.address || null,
        userId: userId,
        contactId: createCustomerDto.contactId || undefined,
      },
    });

    await this.ledgerService.getOrCreateAccountForEntity(
      'CUSTOMER',
      customer.id,
      customer.name,
      customer.contactId,
    );

    return customer;
  }

  async findAll(userId: number | undefined, params: any) {
    const { contactId, query, page = 1, limit = 20, filterByOwner } = params;
    const skip = (page - 1) * limit;
    const take = +limit;

    const where: any = {
      isDeleted: false,
      contactId: contactId ? +contactId : undefined,
      name: query
        ? { contains: query, mode: 'insensitive' as const }
        : undefined,
    };

    // Only filter by userId if explicitly requested (e.g. for "My Customers" view)
    if (filterByOwner && userId) {
      where.userId = userId;
    }

    const [customers, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          contact: { include: { phones: true } },
          user: { select: { id: true, username: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    const data = customers.map((c: any) => {
      if (c.contact) {
        const primaryPhone =
          c.contact.phones && c.contact.phones.length > 0
            ? c.contact.phones[0].phone
            : c.contact.phone;
        return {
          ...c,
          name: c.contact.name || c.name,
          phone: primaryPhone || c.contact.phone || c.phone,
        };
      }
      return c;
    });

    return {
      data,
      meta: {
        total,
        page: +page,
        lastPage: Math.ceil(total / take),
        hasMore: skip + take < total,
      },
    };
  }

  async findOne(id: number) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, isDeleted: false },
      include: { contact: { include: { phones: true } } },
    });

    if (customer && (customer as any).contact) {
      const contact = (customer as any).contact;
      const primaryPhone =
        contact.phones && contact.phones.length > 0
          ? contact.phones[0].phone
          : contact.phone;
      return {
        ...customer,
        name: contact.name || customer.name,
        phone: primaryPhone || contact.phone || customer.phone,
      };
    }
    return customer;
  }

  async update(id: number, updateCustomerDto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });

    // Upgrade: a local customer (no contact) that gets a phone is linked to a Contact. [BE-13]
    if (customer && !customer.contactId && updateCustomerDto.phone) {
      const formattedPhone = this.contactsService.validateAndFormatPhone(
        updateCustomerDto.phone,
      );
      updateCustomerDto.phone = formattedPhone;
      if (customer.userId) {
        const contact = await this.findOrCreateContactForPhone(
          customer.userId,
          updateCustomerDto.name || customer.name || 'Customer',
          formattedPhone,
        );
        updateCustomerDto.contactId = contact.id;
      }
    }

    return this.prisma.customer.update({
      where: { id },
      data: updateCustomerDto,
    });
  }

  /** Find this user's contact by formatted phone (phone column or phones relation), or create it. */
  private async findOrCreateContactForPhone(
    userId: number,
    name: string,
    formattedPhone: string,
  ) {
    const existing = await this.prisma.contact.findFirst({
      where: {
        userId,
        OR: [
          { phone: formattedPhone },
          { phones: { some: { phone: formattedPhone } } },
        ],
      },
    });
    if (existing) return existing;
    return this.contactsService.create(userId, {
      name,
      phone: formattedPhone,
      group: 'Customer',
    });
  }

  remove(id: number) {
    return this.prisma.customer.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
  }
}

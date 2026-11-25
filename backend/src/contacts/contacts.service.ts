import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateContactDto } from './dto/update-contact.dto';

@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService) {}

  // Helper to strictly validate and format phone to E.164
  public validateAndFormatPhone(phone: string): string {
    // 1. Strip all non-digits (preserving + is not strictly needed if we assume input is digits+separators)
    // But let's strip everything to get raw digits.
    let raw = phone.replace(/\D/g, '');

    // 2. Handle Country Code stripping
    // If explicit +91 or 91 with 12/13 digits
    if (raw.length > 10) {
      if (raw.startsWith('91') && raw.length === 12) {
        raw = raw.substring(2);
      } else if (raw.startsWith('1') && raw.length === 11) {
        // generic US support if ever needed, but requirement is strict
        // For now, strict: User said "accepted regardless... strictly accept 10 digit".
        // If I allow 12 digits, I might be too loose.
        // But typical user behavior is pasting +91.
        // I'll stick to my plan: strip 91 if length is 12.
      }
    }

    // 3. Strict 10 Digit Check
    if (raw.length !== 10) {
      throw new HttpException(
        `Phone number must be exactly 10 digits. Provided: ${phone}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    // 4. Format to E.164 (+91 prefix for storage ID/consistency)
    // We assume IN context as per project
    return `+91${raw}`;
  }

  async create(
    userId: number,
    data: {
      name: string;
      phone?: string;
      phones?: (string | { value: string; type?: string })[];
      group?: string;
    },
  ) {
    // Normalize phones to structure { value: string, type: string }
    let rawPhones: { value: string; type: string }[] = [];

    if (data.phones && Array.isArray(data.phones)) {
      data.phones.forEach((p) => {
        if (typeof p === 'string') rawPhones.push({ value: p, type: 'mobile' });
        else if (p && typeof p === 'object' && p.value)
          rawPhones.push({
            value: p.value as string,
            type: (p.type as string) || 'mobile',
          });
      });
    }
    if (data.phone) {
      rawPhones.push({ value: data.phone, type: 'mobile' });
    }

    // De-duplicate by formatted value, preserving type
    const uniquePhones = new Map<string, string>();
    rawPhones.forEach((p) => {
      const fmt = this.validateAndFormatPhone(p.value);
      if (fmt && !uniquePhones.has(fmt)) {
        uniquePhones.set(fmt, p.type);
      }
    });

    const finalPhones = Array.from(uniquePhones.entries()).map(
      ([phone, type]) => ({ phone, type }),
    );

    // Contacts are local only. Writing to the phone's contact book is done by the Android app (MOB-10). [BE-13]
    // 2. Create Local Contact
    return this.prisma.contact.create({
      data: {
        name: data.name,
        phone: finalPhones.length > 0 ? finalPhones[0].phone : null, // Backward compatibility
        group: data.group,
        userId,
        phones: {
          create: finalPhones.map((p) => ({ phone: p.phone, type: p.type })),
        },
      },
      include: { phones: true },
    });
  }

  async update(id: number, updateContactDto: UpdateContactDto) {
    const { phones, phone, ...rest } = updateContactDto;

    // Authorization Check / Fetch Contact
    const contact = await this.prisma.contact.findUnique({ where: { id } });
    if (!contact) throw new Error('Contact not found');

    // Normalize phones
    let rawPhones: { value: string; type: string }[] = [];

    if (phones && Array.isArray(phones)) {
      phones.forEach((p) => {
        if (typeof p === 'string') rawPhones.push({ value: p, type: 'mobile' });
        else if (p && typeof p === 'object' && (p as any).value)
          rawPhones.push({
            value: (p as any).value,
            type: (p as any).type || 'mobile',
          });
      });
    }
    if (phone) {
      rawPhones.push({ value: phone, type: 'mobile' });
    }

    const uniquePhones = new Map<string, string>();
    rawPhones.forEach((p) => {
      const fmt = this.validateAndFormatPhone(p.value);
      if (fmt && !uniquePhones.has(fmt)) {
        uniquePhones.set(fmt, p.type);
      }
    });

    const finalPhones = Array.from(uniquePhones.entries()).map(
      ([phone, type]) => ({ phone, type }),
    );

    const data: any = { ...rest };

    if (phones || phone) {
      data.phone = finalPhones.length > 0 ? finalPhones[0].phone : null; // Backward compatibility
      data.phones = {
        deleteMany: {},
        create: finalPhones.map((p) => ({ phone: p.phone, type: p.type })),
      };
    }

    return this.prisma.contact.update({
      where: { id },
      data: data,
      include: { phones: true },
    });
  }

  async findAll(userId: number | undefined, query: any) {
    const { search, page = 1, limit = 50 } = query;
    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);

    const where: any = {
      userId: userId,
      isDeleted: false,
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { phones: { some: { phone: { contains: search } } } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        include: {
          user: { select: { username: true } },
          phones: true,
        },
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  }

  async findOne(userId: number, id: number) {
    return this.prisma.contact.findFirst({
      where: { id, userId, isDeleted: false },
      include: { phones: true },
    });
  }

  async remove(userId: number, id: number) {
    const contact = await this.findOne(userId, id);
    if (!contact) throw new Error('Contact not found or access denied');

    return this.prisma.contact.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
  }
}

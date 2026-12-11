import { assertNotWipingEstimate } from '../common/estimates/estimate-guard';
import {
  Injectable,
  OnModuleInit,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  isUniqueViolationOn,
  normalizeIdempotencyKey,
} from '../common/idempotency';

import { AuditService } from '../audit/audit.service';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';
import {
  OrderStatus,
  DeliveryStatus,
  PaymentStatus,
  ItemStatus,
  InventoryTransactionType,
  Prisma,
} from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  ACCOUNT_VIEW_SELECT,
  accountView,
  assertCanChangeRecord,
  canChangeRecord,
  loadActor,
} from '../auth/record-access';
import {
  ORDER_FILTERS,
  countOrdersByFilter,
  resolveOrderFilter,
} from './order-filters';

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private prisma: PrismaService,
    private productsService: ProductsService,
    private customersService: CustomersService,
    private auditService: AuditService,
    private inventoryService: InventoryService,
    private ledgerService: LedgerService,
  ) {}

  async onModuleInit() {
    // One-time migration: Calculate Payment Status for existing orders (if default UNPAID is wrong)
    // We can run this safely on startup as it's idempotent-ish (re-calculates correct status)
    // To avoid perf hit on every restart, we could check a flag or just do it once.
    // For now, let's just do it. It's safe.
    // Optimization: Only update those that are UNPAID but have payments?
    // Actually, migration script set UNPAID.
    // const ordersToFix = await this.prisma.order.findMany({
    //     where: { paymentStatus: PaymentStatus.UNPAID },
    //     include: { payments: true }
    // });
    // for (const order of ordersToFix) {
    //     if (order.payments.length > 0) {
    //         const status = this.calculatePaymentStatusLogic(Number(order.totalAmount), order.payments);
    //         if (status !== PaymentStatus.UNPAID) {
    //             await this.prisma.order.update({
    //                 where: { id: order.id },
    //                 data: { paymentStatus: status }
    //             });
    //             this.logger.log(`Migrated Order #${order.id} Payment Status to ${status}`);
    //         }
    //     }
    // }
  }

  // Migration function removed as advanceAmount column is deleted

  async create(
    createOrderDto: CreateOrderDto,
    userId?: number,
    idempotencyKey?: string,
  ) {
    // Duplicate protection: a retried / double-tapped create with the same key returns the
    // order the first request created, before any side effects (customer creation etc.).
    // A same-instant race is caught by the unique index; see createIdempotent(). [ORD-03]
    const key = normalizeIdempotencyKey(idempotencyKey);
    if (key) {
      const existing = await this.findByIdempotencyKey(key);
      if (existing) return existing;
    }

    const {
      items,
      customerId,
      orderDate,
      dueDate,
      paymentMethod,
      discount,
      payments,
      contactId,
      isQuickSale,
      ...rest
    } = createOrderDto;

    // Strict Validation: Customer Identity
    // User Requirement: "Either CustomerId or ContactID is must" (Unless QuickSale which implies Walk-In)
    if (
      !createOrderDto.customerId &&
      !createOrderDto.contactId &&
      !isQuickSale
    ) {
      throw new BadRequestException(
        'Order requires either a valid Customer ID or a Contact ID.',
      );
    }

    const orderData: any = { ...rest };
    // Defaults
    orderData.orderDate = orderDate ? new Date(orderDate) : new Date();
    orderData.dueDate = dueDate ? new Date(dueDate) : null;
    orderData.discount = discount ? Number(discount) : 0;

    // Status Defaults
    // Status is Enum. If 'enquired' comes in string from DTO, we assume DTO validation handles it or we map it.
    // Assuming DTO is loose string, we might need mapping if frontend sends lowercase.
    // Ideally DTO should be updated to Enum, but for safety:
    const statusInput = createOrderDto.status
      ? createOrderDto.status.toUpperCase()
      : 'ENQUIRED';
    orderData.status =
      OrderStatus[statusInput as keyof typeof OrderStatus] ||
      OrderStatus.ENQUIRED;

    orderData.deliveryStatus = DeliveryStatus.CONFIRMED;
    orderData.paymentStatus = PaymentStatus.UNPAID;

    // Remove legacy/frontend-ignored fields if they somehow slipped through
    delete orderData.customerName;
    delete orderData.customerPhone;
    delete orderData.customerAddress;
    delete orderData.advanceAmount;
    delete orderData.paymentAccountId;

    // Quick sale with a new named customer: create the customer BEFORE the order transaction,
    // because CustomersService uses its own client (not `tx`). If the order then fails, the
    // customer simply remains as a normal customer record. [BE-03]
    let implicitCustomerId: number | undefined;
    const isImplicitCustomerCreation =
      isQuickSale &&
      !customerId &&
      !contactId &&
      !!createOrderDto.customerName &&
      createOrderDto.customerName !== 'Walk-In';
    if (isImplicitCustomerCreation) {
      if (!userId)
        throw new BadRequestException(
          'User ID required for new customer creation',
        );
      const newCustomer = await this.customersService.create(
        {
          name: createOrderDto.customerName!,
          phone: createOrderDto.customerPhone,
        },
        userId,
      );
      implicitCustomerId = newCustomer.id;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let finalCustomerId = createOrderDto.customerId || implicitCustomerId;

      // 1. Resolve Customer
      if (isQuickSale && !finalCustomerId && !contactId) {
        // Auto-assign "Walk-In" customer (Default)
        const walkIn = await tx.customer.findFirst({
          where: { name: 'Walk-In' },
        });
        if (walkIn) {
          finalCustomerId = walkIn.id;
        } else {
          const newWalkIn = await tx.customer.create({
            data: { name: 'Walk-In' },
          });
          finalCustomerId = newWalkIn.id;
        }
      } else if (!finalCustomerId && contactId) {
        // Resolve from Contact (Global Lookup)
        const existingCustomer = await tx.customer.findFirst({
          where: { contactId: contactId },
        });

        if (existingCustomer) {
          finalCustomerId = existingCustomer.id;
        } else {
          // Create Customer from Contact
          const contact = await tx.contact.findUnique({
            where: { id: contactId },
            include: { phones: true },
          });
          if (!contact) {
            throw new BadRequestException('Invalid Contact ID provided.');
          }
          const primaryPhone =
            contact.phones && contact.phones.length > 0
              ? contact.phones[0].phone
              : contact.phone;
          const newCustomer = await tx.customer.create({
            data: {
              name: contact.name,
              phone: primaryPhone,
              userId: userId,
              contactId: contactId,
            },
          });
          finalCustomerId = newCustomer.id;
        }
      }

      if (!finalCustomerId) {
        throw new BadRequestException(
          'Could not resolve a valid Customer for this order.',
        );
      }

      // 2. Process Items
      const processedItems = await this.processItems(items, tx);

      // 3. Create Order
      const order = await tx.order.create({
        data: {
          ...orderData, // contains notes, totalAmount
          idempotencyKey: key,
          createdBy: userId ? { connect: { id: userId } } : undefined,
          customer: { connect: { id: finalCustomerId } },
          isQuickSale: isQuickSale || false,
          items: {
            create: processedItems.map((item) => ({
              productId: item.productId,
              productName: item.productName || 'Unknown Product', // Fallback if somehow missing
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.lineTotal,
              status: ItemStatus.CONFIRMED,
              estimateData: item.estimateData ?? Prisma.DbNull, // SQL NULL, not JSON null [EST-02]
              savedEstimateId: item.savedEstimateId ?? null,
            })),
          },
        },
        include: {
          items: {
            include: {
              images: true,
              savedEstimate: true,
              product: { include: { category: true } },
            },
          },
          customer: true,
        },
      });

      // 4. Handle Payments (Strict Payment Method usage)
      if (payments && payments.length > 0) {
        for (const p of payments) {
          await tx.payment.create({
            data: {
              orderId: order.id,
              amount: p.amount,
              method: p.method,
              date: new Date(),
              note: p.note || p.method, // Use method as note if note missing
              accountId: p.accountId,
              createdById: userId,
            },
          });
        }
      } else if (
        createOrderDto.advanceAmount &&
        Number(createOrderDto.advanceAmount) > 0
      ) {
        // Handle Legacy/Frontend 'advanceAmount' field
        // This ensures that new orders created with an advance are properly recorded in the payments table.
        await tx.payment.create({
          data: {
            orderId: order.id,
            amount: Number(createOrderDto.advanceAmount),
            method: createOrderDto.paymentMethod || 'ADVANCE',
            date: new Date(),
            note: `Initial Advance for Order #${order.id}`,
            accountId: createOrderDto.paymentAccountId || undefined,
            createdById: userId,
          },
        });
      }

      // Re-fetch order with payments to return complete object
      const fullOrder = await tx.order.findUnique({
        where: { id: order.id },
        include: { items: true, customer: true, payments: true },
      });

      if (!fullOrder) {
        throw new Error('Failed to retrieve created order');
      }

      // 5. Ledger entries, in the same transaction so the books can't drift from the order [BE-01]
      await this.syncOrderLedger(tx, fullOrder.id, 'created');
      for (const p of fullOrder.payments) {
        await this.recordPaymentLedger(tx, fullOrder, p);
      }

      return fullOrder;
    });

    if (userId) {
      await this.auditService.log(userId, 'CREATE', 'Order', result.id, {
        totalAmount: result.totalAmount,
      });
    }

    return result;
  }

  /**
   * create() plus the race case: if two requests with the same key both pass the
   * "already exists?" check, the unique index rejects the second insert (rolling back its
   * whole transaction) and we return the first request's order instead. [ORD-03]
   */
  async createIdempotent(
    createOrderDto: CreateOrderDto,
    userId?: number,
    idempotencyKey?: string,
  ) {
    try {
      return await this.create(createOrderDto, userId, idempotencyKey);
    } catch (err) {
      const key = normalizeIdempotencyKey(idempotencyKey);
      if (key && isUniqueViolationOn(err, 'idempotency_key')) {
        const existing = await this.findByIdempotencyKey(key);
        if (existing) return existing;
      }
      throw err;
    }
  }

  /** The order a previous create with this idempotency key produced (same shape create() returns). */
  private findByIdempotencyKey(key: string) {
    return this.prisma.order.findUnique({
      where: { idempotencyKey: key },
      include: { items: true, customer: true, payments: true },
    });
  }

  /** Revenue is on the books once an order is confirmed (and stays there through delivery/closing). */
  private isRevenueRecognised(status: OrderStatus) {
    return (
      status === OrderStatus.CONFIRMED ||
      status === OrderStatus.DELIVERED ||
      status === OrderStatus.CLOSED
    );
  }

  private customerLedgerAccount(
    tx: Prisma.TransactionClient,
    order: {
      customerId: number | null;
      customer?: { name: string; contactId: number | null } | null;
    },
  ) {
    return this.ledgerService.getOrCreateAccountForEntity(
      'CUSTOMER',
      order.customerId!,
      order.customer?.name || 'Walk-In',
      order.customer?.contactId,
      tx,
    );
  }

  /**
   * Rewrites an order's revenue entry (debit customer / credit sales revenue).
   * Always called with the transaction client of the write that changed the order, so the order
   * and the books commit or roll back together. Errors propagate on purpose. [BE-01]
   */
  private async syncOrderLedger(
    tx: Prisma.TransactionClient,
    orderId: number,
    action: string,
  ) {
    await this.ledgerService.deleteEntriesForSource('ORDER', orderId, tx);
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { customer: true },
    });
    if (
      !order ||
      !order.customerId ||
      !this.isRevenueRecognised(order.status)
    ) {
      return;
    }
    const customerAccount = await this.customerLedgerAccount(tx, order);
    const salesRevenueAccount = await this.ledgerService.getSystemAccount(
      'SALES_REVENUE',
      tx,
    );
    await this.ledgerService.recordDoubleEntry(
      {
        transactionId: `ORDER-${order.id}`,
        sourceType: 'ORDER',
        sourceId: order.id,
        date: order.orderDate,
        debitAccountId: customerAccount.id,
        creditAccountId: salesRevenueAccount.id,
        amount: Number(order.totalAmount) - Number(order.discount || 0),
        note: `Order #${order.id} ${action} for customer ${order.customer?.name || 'Walk-In'}`,
      },
      tx,
    );
  }

  /** Records one payment's entry (debit cash/bank account / credit customer) inside `tx`. [BE-01] */
  private async recordPaymentLedger(
    tx: Prisma.TransactionClient,
    order: {
      id: number;
      customerId: number | null;
      customer?: { name: string; contactId: number | null } | null;
    },
    payment: {
      id: number;
      date: Date;
      amount: Prisma.Decimal | number;
      accountId: number | null;
      note: string | null;
    },
  ) {
    if (!order.customerId) return;
    const customerAccount = await this.customerLedgerAccount(tx, order);
    const cashAccount = await this.ledgerService.getSystemAccount('CASH', tx);
    await this.ledgerService.recordDoubleEntry(
      {
        transactionId: `PAYMENT-${payment.id}`,
        sourceType: 'PAYMENT',
        sourceId: payment.id,
        date: payment.date,
        debitAccountId: payment.accountId || cashAccount.id,
        creditAccountId: customerAccount.id,
        amount: Number(payment.amount),
        note:
          payment.note ||
          `Payment of ${payment.amount} received for Order #${order.id}`,
      },
      tx,
    );
  }

  // Helper handling new product creation
  private async processItems(items: any[], tx: any) {
    const processed: any[] = [];
    for (const item of items) {
      let productId = item.productId;
      const productName = item.productName;

      // If no ID but has name, use the existing product with that name
      if (!productId && productName) {
        const existing = await tx.product.findFirst({
          where: { name: { equals: productName, mode: 'insensitive' } },
        });

        if (existing) {
          productId = existing.id;
        } else {
          // Products need a category, which an order line doesn't carry. Creating one here used
          // to crash with a 500 (Prisma: "Argument category is missing"). Clients must pick an
          // existing product or create it first (the web's "+ Create" product form does). [BE-11]
          throw new BadRequestException(
            `Product "${productName}" does not exist. Select it from the list or create it first.`,
          );
        }
      }
      processed.push({
        ...item,
        productId,
        estimateData: item.estimateData,
        savedEstimateId: item.savedEstimateId,
      });
    }
    return processed;
  }

  /**
   * Save an order's lines without losing their history [ORD-20]. Lines sent with their `id` are
   * updated in place (status, photos and estimate links stay); lines without one are added;
   * lines left out are removed. Editing used to delete and recreate every line, which reset
   * delivered items to Confirmed and failed for lines with photos.
   *
   * - A delivered line can't be removed (its stock already left); undo the delivery first.
   * - A line with photos can't be removed; remove the photos first.
   * - Changing a delivered line's product or quantity moves stock by the difference.
   */
  private async syncItems(tx: any, orderId: number, items: any[]) {
    const existing: any[] = await tx.orderItem.findMany({
      where: { orderId },
      include: { _count: { select: { images: true } } },
    });
    const byId = new Map(existing.map((i) => [i.id, i]));
    const processed = await this.processItems(items, tx);

    const keptIds = new Set<number>();
    for (const item of processed) {
      if (item.id != null && byId.has(item.id)) keptIds.add(item.id);
    }
    const label = (i: any) => i.productName || `item #${i.id}`;

    for (const old of existing) {
      if (keptIds.has(old.id)) continue;
      if (old.status === ItemStatus.DELIVERED) {
        throw new BadRequestException(
          `"${label(old)}" is already delivered, so it can't be removed. Undo its delivery first.`,
        );
      }
      if (old._count.images > 0) {
        throw new BadRequestException(
          `"${label(old)}" has photos, so it can't be removed. Remove its photos first.`,
        );
      }
    }
    if (existing.some((i) => !keptIds.has(i.id))) {
      await tx.orderItem.deleteMany({
        where: { orderId, id: { notIn: [...keptIds] } },
      });
    }

    for (const item of processed) {
      const fields = {
        productId: item.productId,
        productName: item.productName,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
        estimateData: item.estimateData ?? Prisma.DbNull, // SQL NULL, not JSON null [EST-02]
        savedEstimateId: item.savedEstimateId ?? null,
      };
      const old = item.id != null ? byId.get(item.id) : undefined;
      if (!old) {
        await tx.orderItem.create({
          data: { ...fields, orderId, status: ItemStatus.CONFIRMED },
        });
        continue;
      }
      if (old.status === ItemStatus.DELIVERED) {
        const oldQty = Number(old.quantity);
        const newQty = Number(item.quantity);
        if (old.productId !== item.productId) {
          if (old.productId)
            await this.inventoryService.adjustStock(
              old.productId, oldQty, InventoryTransactionType.ADJUSTMENT, orderId,
              `Order #${orderId}: delivered item changed, returned`, tx,
            );
          if (item.productId)
            await this.inventoryService.adjustStock(
              item.productId, -newQty, InventoryTransactionType.SALE, orderId,
              `Order #${orderId}: delivered item changed`, tx,
            );
        } else if (old.productId && oldQty !== newQty) {
          await this.inventoryService.adjustStock(
            old.productId, oldQty - newQty, InventoryTransactionType.ADJUSTMENT, orderId,
            `Order #${orderId}: delivered quantity ${oldQty} → ${newQty}`, tx,
          );
        }
      }
      await tx.orderItem.update({ where: { id: old.id }, data: fields });
    }
  }

  async findAll(
    view?: string,
    page: number = 1,
    limit: number = 20,
    search?: string,
    filter?: string,
  ) {
    const isHistory = view === 'history';
    const statusFilter = isHistory
      ? { in: [OrderStatus.CLOSED, OrderStatus.CANCELLED] }
      : { notIn: [OrderStatus.CLOSED, OrderStatus.CANCELLED] };

    // Base = view + search. Chip counts are computed on this; the chip filter narrows the page.
    const base: Prisma.OrderWhereInput = {
      isDeleted: false,
      status: statusFilter,
    };
    if (search) {
      // Customer name, phone or order number [O-9]
      const term = search.trim();
      base.OR = [
        { customer: { name: { contains: term, mode: 'insensitive' } } },
        { customer: { phone: { contains: term.replace(/\s+/g, '') } } },
        { orderNo: { contains: term, mode: 'insensitive' } },
      ];
    }

    // Server-side chip filter, so it applies across all pages, not just the loaded one [ORD-01]
    const filterKey = resolveOrderFilter(filter);
    const where: Prisma.OrderWhereInput = filterKey
      ? { AND: [base, ORDER_FILTERS[filterKey]] }
      : base;

    const skip = (page - 1) * limit;

    const [orders, total, groups] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: {
          customer: true,
          createdBy: {
            select: { id: true, username: true },
          },
          items: {
            include: {
              images: true,
              savedEstimate: true,
              product: { include: { category: true } },
            },
          },
          payments: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: skip,
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({
        by: ['status', 'deliveryStatus'],
        where: base,
        orderBy: [{ status: 'asc' }, { deliveryStatus: 'asc' }],
        _count: { _all: true },
      }),
    ]);

    const data = orders.map((order) => this.calculateOrderTotals(order));
    const outstanding = await this.sumOutstanding(where);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        // Sum of positive balances across ALL matching orders (not just this page) [ORD-10]
        outstanding,
        filter: filterKey ?? 'All',
        // Count per chip for the current view + search (for chip badges) [ORD-01]
        counts: countOrdersByFilter(
          groups.map((g) => ({
            status: g.status,
            deliveryStatus: g.deliveryStatus,
            count: (g._count as { _all: number })._all,
          })),
          isHistory,
        ),
      },
    };
  }

  /**
   * Total still owed on the orders matching `where`: per order max(0, total - discount - paid),
   * so an overpaid order doesn't hide what others owe. Same balance rule as calculateOrderTotals.
   * Enquiries aren't owed yet, so they never count (same as Who owes me, O-1).
   */
  private async sumOutstanding(listWhere: Prisma.OrderWhereInput): Promise<number> {
    const where: Prisma.OrderWhereInput = {
      AND: [listWhere, { status: { not: OrderStatus.ENQUIRED } }],
    };
    const [orders, paid] = await Promise.all([
      this.prisma.order.findMany({
        where,
        select: { id: true, totalAmount: true, discount: true },
      }),
      this.prisma.payment.groupBy({
        by: ['orderId'],
        where: { order: where },
        _sum: { amount: true },
      }),
    ]);
    const paidByOrder = new Map(
      paid.map((p) => [p.orderId, Number(p._sum.amount ?? 0)]),
    );
    const sum = orders.reduce((acc, o) => {
      const balance =
        Number(o.totalAmount) -
        Number(o.discount ?? 0) -
        (paidByOrder.get(o.id) ?? 0);
      return acc + Math.max(0, balance);
    }, 0);
    return Math.round(sum * 100) / 100;
  }

  /**
   * Who owes me money (O-1): every customer with an unpaid balance, biggest first.
   * - "due": delivered (status DELIVERED, or partly / fully delivered) and not fully paid.
   * - "onDelivery": confirmed, not delivered yet; collected when it's delivered.
   * Enquiries, cancelled and closed orders don't count (closed = settled). Balance uses the same
   * rule as elsewhere: total - discount - paid; amounts under ₹1 are ignored (rounding).
   */
  async findDues() {
    const orders = await this.prisma.order.findMany({
      where: {
        isDeleted: false,
        status: { notIn: [OrderStatus.ENQUIRED, OrderStatus.CANCELLED, OrderStatus.CLOSED] },
      },
      select: {
        id: true,
        orderNo: true,
        orderDate: true,
        dueDate: true,
        status: true,
        deliveryStatus: true,
        totalAmount: true,
        discount: true,
        isQuickSale: true,
        customer: { select: { id: true, name: true, phone: true, address: true } },
      },
    });
    const paid = await this.prisma.payment.groupBy({
      by: ['orderId'],
      where: { orderId: { in: orders.map((o) => o.id) } },
      _sum: { amount: true },
    });
    const paidByOrder = new Map(paid.map((p) => [p.orderId, Number(p._sum.amount ?? 0)]));
    const round = (n: number) => Math.round(n * 100) / 100;

    type Line = {
      id: number;
      orderNo: string | null;
      orderDate: Date;
      dueDate: Date | null;
      status: string;
      deliveryStatus: string | null;
      total: number;
      paid: number;
      balance: number;
      bucket: 'due' | 'onDelivery';
    };
    type Row = {
      customerId: number | null;
      name: string;
      phone: string | null;
      address: string | null;
      due: number;
      onDelivery: number;
      orders: Line[];
    };
    const byCustomer = new Map<string, Row>();
    for (const o of orders) {
      const total = Number(o.totalAmount) - Number(o.discount ?? 0);
      const p = paidByOrder.get(o.id) ?? 0;
      const balance = round(total - p);
      if (balance < 1) continue;
      const delivered =
        o.status === OrderStatus.DELIVERED ||
        o.deliveryStatus === 'PARTIALLY_DELIVERED' ||
        o.deliveryStatus === 'FULLY_DELIVERED';
      const bucket = delivered ? 'due' : 'onDelivery';
      // Orders without a customer are listed one by one
      const key = o.customer ? `c${o.customer.id}` : `o${o.id}`;
      const row =
        byCustomer.get(key) ??
        ({
          customerId: o.customer?.id ?? null,
          name: o.customer?.name?.trim() || (o.isQuickSale ? 'Walk-In' : 'No customer'),
          phone: o.customer?.phone ?? null,
          address: o.customer?.address ?? null,
          due: 0,
          onDelivery: 0,
          orders: [],
        } as Row);
      row[bucket] = round(row[bucket] + balance);
      row.orders.push({
        id: o.id,
        orderNo: o.orderNo,
        orderDate: o.orderDate,
        dueDate: o.dueDate,
        status: o.status,
        deliveryStatus: o.deliveryStatus,
        total: round(total),
        paid: round(p),
        balance,
        bucket,
      });
      byCustomer.set(key, row);
    }
    const customers = [...byCustomer.values()];
    for (const c of customers) c.orders.sort((a, b) => b.balance - a.balance);
    customers.sort((a, b) => b.due - a.due || b.onDelivery - a.onDelivery);
    return {
      totals: {
        due: round(customers.reduce((s, c) => s + c.due, 0)),
        onDelivery: round(customers.reduce((s, c) => s + c.onDelivery, 0)),
      },
      customers,
    };
  }

  async findProductionOrders(userId: number) {
    return this.prisma.order.findMany({
      where: {
        // createdById: userId, // Allow viewing all? Or just own? Usually production is global.
        // Let's stick to global for now, or maybe filtered by user if needed.
        // But user constraint is common in this codebase.
        // Actually, for a "Production Module", it's likely a shared view for the workshop.
        // I will NOT filter by createdById for now to allow all production staff to see.
        // Wait, other methods filter by `createdById` or `userId`.
        // Let's check `findAll`. It filters by `where: { isDeleted: false, ...query }`.

        isDeleted: false,
        status: { in: [OrderStatus.CONFIRMED] }, // Production view only shows Confirmed (active)
        // Delivery status can be anything except maybe FULLY_DELIVERED?
        deliveryStatus: { not: DeliveryStatus.FULLY_DELIVERED },
      },
      include: {
        customer: true,
        items: {
          include: {
            product: true, // To show original product name or details if needed
          },
        },
      },
      orderBy: {
        orderDate: 'asc', // FIFO
      },
    });
  }

  async findProductionItems(categoryId: number, productId?: number) {
    const where: any = {
      order: {
        status: { in: [OrderStatus.CONFIRMED] },
        deliveryStatus: { not: DeliveryStatus.FULLY_DELIVERED },
        isDeleted: false,
      },
      status: { not: ItemStatus.DELIVERED }, // New: Hide delivered items from queue
      product: {
        categoryId: Number(categoryId),
      },
    };

    if (productId) {
      where.product.id = Number(productId);
    }

    const items = await this.prisma.orderItem.findMany({
      where,
      include: {
        order: {
          include: { customer: true },
        },
        product: true,
      },
      orderBy: [
        { order: { dueDate: 'asc' } }, // Sort by Due Date
        { order: { orderDate: 'asc' } },
      ],
    });

    return items.map((item) => ({
      id: item.id,
      productName: item.productName || item.product?.name,
      quantity: Number(item.quantity),
      bookedPrice: Number(item.unitPrice),
      description: item.description,
      customerName: item.order?.customer?.name || 'Walk-In',
      orderNo: item.order?.orderNo || (item.order ? `#${item.order.id}` : '-'),
      orderDate: item.order?.orderDate,
      dueDate: item.order?.dueDate,
      status: item.status,
      orderId: item.orderId,
    }));
  }

  /** `viewerId` adds, per payment, who recorded it, its account and whether the viewer may change it. [A-4, A-5] */
  async findOne(idOrOrderNo: number | string, viewerId?: number) {
    let whereClause: any;

    if (
      typeof idOrOrderNo === 'string' &&
      idOrOrderNo.toUpperCase().startsWith('ORD-')
    ) {
      whereClause = { orderNo: idOrOrderNo.toUpperCase() };
    } else {
      const parsedId = parseInt(String(idOrOrderNo), 10);
      if (!isNaN(parsedId)) {
        whereClause = { id: parsedId };
      } else {
        return null;
      }
    }

    const order = await this.prisma.order.findFirst({
      where: whereClause,
      include: {
        customer: true,
        items: {
          include: {
            images: true,
            savedEstimate: true,
            product: { include: { category: true } },
          },
        },
        payments: {
          orderBy: { date: 'desc' },
          include: {
            createdBy: { select: { username: true } },
            account: { select: ACCOUNT_VIEW_SELECT },
          },
        },
      },
    });

    if (order) {
      const actor = viewerId ? await loadActor(this.prisma, viewerId) : null;
      if (order.payments) order.payments = order.payments.map(({ account, createdBy, ...p }) => ({
        ...p,
        recordedBy: createdBy?.username ?? null,
        account: accountView(account),
        ...(viewerId ? { canEdit: canChangeRecord(actor, p.createdById) } : {}),
      })) as any;
      return this.calculateOrderTotals(order);
    }
    return null;
  }

  private calculateOrderTotals(order: any) {
    const totalAmount = Number(order.totalAmount);
    const totalPayments =
      order.payments?.reduce((sum, p) => sum + Number(p.amount), 0) || 0;
    const discount = Number(order.discount || 0);
    // Determine advanceAmount from payments logic for backward compat in UI response
    // Or just return totalPayments as "paidAmount"

    const remainingBalance = totalAmount - totalPayments - discount;

    return {
      ...order,
      paidAmount: totalPayments,
      advanceAmount: totalPayments, // Backward compatibility for Frontend
      remainingBalance,
      // The stored payment_status was never recalculated (every order read UNPAID), and
      // nothing else reads it, so derive it from the amounts each time an order is served.
      // Balance-based, so a Closed order whose balance was written off reads Paid. [ORD-18]
      paymentStatus:
        totalAmount > 0 && remainingBalance <= 0
          ? PaymentStatus.FULLY_PAID
          : totalPayments > 0
            ? PaymentStatus.PARTIALLY_PAID
            : PaymentStatus.UNPAID,
    };
  }

  async update(id: number, dto: UpdateOrderDto, userId?: number) {
    const {
      items,
      customerId,
      status,
      payments,
      contactId,
      paymentMethod,
      advanceAmount,
      ...rest
    } = dto;

    // Explicit transformations to ensure types match Prisma schema
    const orderData: any = { ...rest };
    if (orderData.orderDate)
      orderData.orderDate = new Date(orderData.orderDate);
    if (orderData.dueDate) orderData.dueDate = new Date(orderData.dueDate);
    if (orderData.discount) orderData.discount = Number(orderData.discount);
    if (orderData.totalAmount)
      orderData.totalAmount = Number(orderData.totalAmount);

    // Remove fields not in Order schema to prevent Prisma validation error
    delete orderData.customerName;
    delete orderData.customerPhone;
    delete orderData.customerAddress;
    delete orderData.paymentAccountId;

    const result = await this.prisma.$transaction(async (tx) => {
      // Logic: If status changing to 'closed', calculate balance and set discount
      let discountUpdate = {};
      // Case-insensitive: the web list sends 'CLOSED', the form sends lowercase. [ORD-15]
      if (status?.toUpperCase() === OrderStatus.CLOSED) {
        // Need current totals to calculate remaining balance
        const currentOrder = await tx.order.findUnique({
          where: { id },
          include: { payments: true },
        });
        if (currentOrder) {
          const newTotal =
            orderData.totalAmount !== undefined
              ? Number(orderData.totalAmount)
              : Number(currentOrder.totalAmount);
          const totalPaid = currentOrder.payments.reduce(
            (s, p) => s + Number(p.amount),
            0,
          );
          const balance = newTotal - totalPaid;
          if (balance > 0) {
            discountUpdate = { discount: balance };
          }
        }
      }

      let finalCustomerId = customerId;

      // Handle New Customer Creation from Context/Contact (If CustomerId=0)
      // Since customerName is removed from DTO, we can only create via ContactId or use existing
      if (customerId === 0 && contactId) {
        // Try to find customer by contact (Global Lookup)
        const existing = await tx.customer.findFirst({ where: { contactId } });
        if (existing) {
          finalCustomerId = existing.id;
        } else {
          // Create from Contact
          const contact = await tx.contact.findUnique({
            where: { id: contactId },
            include: { phones: true },
          });
          if (contact) {
            const primaryPhone =
              contact.phones && contact.phones.length > 0
                ? contact.phones[0].phone
                : contact.phone;
            const newCustomer = await tx.customer.create({
              data: {
                name: contact.name,
                phone: primaryPhone,
                userId,
                contactId,
              },
            });
            finalCustomerId = newCustomer.id;
          }
        }
      } else if (customerId === 0) {
        // If no contactId provided, we can't create a customer "from name" anymore as name is gone.
        // Throw error or ignore?
        // Assuming strict validation logic prevents this scenario via frontend, but to be safe:
        // We just leave finalCustomerId as 0 or undefined, which might fail FK constraint or be handled.
        // Actually, if customerId is optional in DTO, it might be undefined here.
        // If it is 0, user intended "New".
        // But without Name, we can't. So we skip update of customer field in that case.
        finalCustomerId = undefined;
      }

      // 1. Update Order details
      const newStatus = status
        ? OrderStatus[status.toUpperCase() as keyof typeof OrderStatus]
        : undefined;

      const isDelivering =
        newStatus === OrderStatus.DELIVERED || newStatus === OrderStatus.CLOSED;
      if (isDelivering) {
        orderData.deliveryStatus = DeliveryStatus.FULLY_DELIVERED;
      }

      await tx.order.update({
        where: { id },
        data: {
          ...orderData,
          status: newStatus,
          ...discountUpdate,
          customer: finalCustomerId
            ? { connect: { id: finalCustomerId } }
            : undefined,
          updatedBy: userId ? { connect: { id: userId } } : undefined,
        },
      });

      // 2. Items: update in place (before delivering, so new lines get delivered too) [ORD-20]
      if (items) {
        await this.syncItems(tx, id, items);
        if (!isDelivering) {
          const current = await tx.orderItem.findMany({ where: { orderId: id } });
          await tx.order.update({
            where: { id },
            data: { deliveryStatus: this.calculateDeliveryStatusLogic(current) },
          });
        }
      }

      if (isDelivering) {
        // Inventory: Find items NOT already delivered and deduct stock
        const undeliveredItems = await tx.orderItem.findMany({
          where: { orderId: id, status: { not: ItemStatus.DELIVERED } },
        });

        for (const item of undeliveredItems) {
          if (item.productId) {
            await this.inventoryService.adjustStock(
              item.productId,
              -Number(item.quantity),
              InventoryTransactionType.SALE,
              id,
              `Order #${id} Delivered`,
              tx,
            );
          }
        }

        await tx.orderItem.updateMany({
          where: { orderId: id },
          data: { status: ItemStatus.DELIVERED },
        });
      }

      const updated = await tx.order.findUnique({
        where: { id },
        include: {
          items: {
            include: {
              images: true,
              savedEstimate: true,
              product: { include: { category: true } },
            },
          },
          customer: true,
          payments: true,
        },
      });

      // Ledger: rewrite the order's revenue entry inside this transaction [BE-01]
      await this.syncOrderLedger(tx, id, 'updated');

      return this.calculateOrderTotals(updated);
    });

    if (userId) {
      await this.auditService.log(userId, 'UPDATE', 'Order', id, {
        status: dto.status,
      });
    }

    return result;
  }

  async addPayment(
    orderId: number,
    amount: number,
    method: string,
    date: Date,
    note?: string,
    accountId?: number,
    userId?: number,
  ) {
    const payment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          orderId,
          amount,
          method,
          date,
          note,
          accountId,
          createdById: userId,
        },
      });
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { customer: true },
      });
      if (!order) throw new BadRequestException(`Order #${orderId} not found`);
      // Ledger entry in the same transaction [BE-01]
      await this.recordPaymentLedger(tx, order, created);
      return created;
    });
    if (userId) {
      await this.auditService.log(userId, 'CREATE', 'Payment', payment.id, {
        orderId,
        amount,
      });
    }

    return payment;
  }

  async syncPayments(
    orderId: number,
    payments: {
      id?: number;
      amount: number;
      method?: string;
      date: string;
      note?: string;
      accountId?: number;
    }[],
    userId?: number,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Get existing payments
      const existing = await tx.payment.findMany({
        where: { orderId },
        select: {
          id: true,
          amount: true,
          date: true,
          note: true,
          accountId: true,
          createdById: true,
          createdBy: { select: { username: true } },
        },
      });
      const existingIds = new Set(existing.map((p) => p.id));

      const incomingIds = new Set(
        payments.filter((p) => p.id).map((p) => p.id),
      );

      // Someone else's payments may be kept as they are, but not changed or removed. [A-5]
      const actor = await loadActor(tx, userId);
      const locked = new Set<number>();
      for (const e of existing) {
        if (canChangeRecord(actor, e.createdById)) continue;
        const incoming = payments.find((p) => p.id === e.id);
        if (!incoming) assertCanChangeRecord(actor, e, 'payment');
        else if (paymentChanged(e, incoming)) assertCanChangeRecord(actor, e, 'payment');
        locked.add(e.id);
      }

      // 2. Delete payments not in incoming list
      const toDelete = [...existingIds].filter((id) => !incomingIds.has(id));
      if (toDelete.length > 0) {
        await tx.payment.deleteMany({ where: { id: { in: toDelete } } });
      }

      // 3. Upsert (Update existing, Create new)
      for (const p of payments) {
        const data = {
          amount: Number(p.amount),
          method: p.method || 'CASH',
          date: new Date(p.date),
          note: p.note,
          accountId: p.accountId,
        };

        if (p.id && locked.has(p.id)) continue; // unchanged, not ours: leave it exactly as it is
        if (p.id && existingIds.has(p.id)) {
          await tx.payment.update({
            where: { id: p.id },
            data: { ...data, updatedById: userId },
          });
        } else {
          await tx.payment.create({
            data: {
              ...data,
              orderId,
              createdById: userId,
            },
          });
        }
      }

      // Ledger: rewrite payment entries inside this transaction [BE-01]
      for (const pid of existingIds) {
        await this.ledgerService.deleteEntriesForSource('PAYMENT', pid, tx);
      }
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { customer: true, payments: true },
      });
      if (order) {
        for (const p of order.payments) {
          await this.recordPaymentLedger(tx, order, p);
        }
      }

      return { success: true };
    });
    if (userId) {
      await this.auditService.log(userId, 'UPDATE', 'Payment', orderId, {
        action: 'SYNC_PAYMENTS',
      });
    }

    return result;
  }

  async remove(id: number, userId?: number) {
    const result = await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.order.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
      });
      // Remove the order's ledger entries in the same transaction [BE-01]
      await this.ledgerService.deleteEntriesForSource('ORDER', id, tx);
      const payments = await tx.payment.findMany({ where: { orderId: id } });
      for (const p of payments) {
        await this.ledgerService.deleteEntriesForSource('PAYMENT', p.id, tx);
      }
      return deleted;
    });
    if (userId) {
      await this.auditService.log(userId, 'DELETE', 'Order', id);
    }

    return result;
  }

  // --- GST Invoice Logic ---

  async getGstInvoice(orderId: number) {
    return this.prisma.gstInvoice.findUnique({ where: { orderId } });
  }

  async upsertGstInvoice(orderId: number, data: any, userId?: number) {
    // 1. Check if exists
    const existing = await this.prisma.gstInvoice.findUnique({
      where: { orderId },
    });

    if (existing) {
      // Update
      const updated = await this.prisma.gstInvoice.update({
        where: { orderId },
        data: {
          items: data.items,
          customerName: data.customerName,
          subtotal: data.subtotal,
          discount: data.discount,
          totalAmount: data.totalAmount,
        },
      });
      return updated;
    } else {
      // Create New
      // Generate Invoice Number: GST-YYYY-SEQ (e.g. GST-2025-0001)
      const invoiceNo = await this.generateNextGstInvoiceNo();

      const created = await this.prisma.gstInvoice.create({
        data: {
          orderId,
          invoiceNo,
          customerName: data.customerName,
          items: data.items,
          subtotal: data.subtotal,
          discount: data.discount,
          totalAmount: data.totalAmount,
        },
      });

      if (userId)
        await this.auditService.log(
          userId,
          'CREATE',
          'GstInvoice',
          created.id,
          { invoiceNo },
        );
      return created;
    }
  }

  private async generateNextGstInvoiceNo() {
    // Format: GST-{Year}-{4digitSeq}
    const year = new Date().getFullYear();
    const prefix = `GST-${year}-`;

    // Find last invoice created this year (crudely by filtering string if possible, or just last created)
    // Prisma doesn't support 'startsWith' easily on all DBs, but Postgres ILIKE, or just get last ID.
    // Better strategy: count? No, gaps.
    // Strategy: Get last created GstInvoice. Check if it starts with current prefix.

    const lastInvoice = await this.prisma.gstInvoice.findFirst({
      orderBy: { id: 'desc' },
    });

    let seq = 1;
    if (lastInvoice && lastInvoice.invoiceNo.startsWith(prefix)) {
      const parts = lastInvoice.invoiceNo.split('-');
      if (parts.length === 3) {
        const lastSeq = parseInt(parts[2], 10);
        if (!isNaN(lastSeq)) {
          seq = lastSeq + 1;
        }
      }
    }

    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  // --- Helper Methods for Satus Logic ---

  private calculatePaymentStatusLogic(
    total: number,
    payments?: any[],
    knownPaid?: number,
  ): PaymentStatus {
    let paid = knownPaid !== undefined ? knownPaid : 0;
    if (payments) {
      paid = payments.reduce((sum, p) => sum + Number(p.amount), 0);
    }

    if (paid >= total && total > 0) return PaymentStatus.FULLY_PAID;
    if (paid > 0) return PaymentStatus.PARTIALLY_PAID;
    return PaymentStatus.UNPAID;
  }

  private calculateDeliveryStatusLogic(items: any[]): DeliveryStatus {
    if (!items || items.length === 0) return DeliveryStatus.CONFIRMED;

    const distinct = new Set(items.map((i) => i.status));

    if (distinct.has(ItemStatus.DELIVERED) && distinct.size === 1)
      return DeliveryStatus.FULLY_DELIVERED;
    if (distinct.has(ItemStatus.DELIVERED))
      return DeliveryStatus.PARTIALLY_DELIVERED;
    if (
      distinct.has(ItemStatus.READY) ||
      distinct.has(ItemStatus.IN_PRODUCTION)
    )
      return DeliveryStatus.IN_PRODUCTION;
    // If some ready and some confirmed? Still IN_PRODUCTION or READY?
    // "In Production': At least one item 'In Production' or 'Ready'." from plan.

    if (
      items.some(
        (i) =>
          i.status === ItemStatus.IN_PRODUCTION ||
          i.status === ItemStatus.READY,
      )
    ) {
      // If all are READY?
      if (items.every((i) => i.status === ItemStatus.READY))
        return DeliveryStatus.READY;
      return DeliveryStatus.IN_PRODUCTION;
    }

    return DeliveryStatus.CONFIRMED;
  }

  async updateItemStatus(itemId: number, status: string, userId?: number) {
    // Status string from frontend likely 'In Production', need mapping or strict enum
    // Map to Enum
    const map: Record<string, ItemStatus> = {
      Confirmed: ItemStatus.CONFIRMED,
      'In Production': ItemStatus.IN_PRODUCTION,
      Ready: ItemStatus.READY,
      Delivered: ItemStatus.DELIVERED,
    };
    const enumStatus =
      map[status] || ItemStatus[status as keyof typeof ItemStatus];

    if (!enumStatus)
      throw new BadRequestException(`Invalid Item Status: ${status}`);

    // Inventory Hook: Check previous status
    const currentItem = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
    });

    if (
      currentItem &&
      enumStatus === ItemStatus.DELIVERED &&
      currentItem.status !== ItemStatus.DELIVERED
    ) {
      if (currentItem.productId) {
        await this.inventoryService.adjustStock(
          currentItem.productId,
          -Number(currentItem.quantity),
          InventoryTransactionType.SALE,
          currentItem.orderId || 0,
          `Item #${itemId} Delivered`,
        );
      }
    }

    const item = await this.prisma.orderItem.update({
      where: { id: itemId },
      data: { status: enumStatus },
      include: { order: { include: { items: true, payments: true } } },
    });

    if (item.order) {
      // Recalc Order Delivery Status
      const newDeliveryStatus = this.calculateDeliveryStatusLogic(
        item.order.items,
      );

      const statusUpdate: any = { deliveryStatus: newDeliveryStatus };
      const currentStatus = item.order.status;

      // Logic: Rollback or Auto-Deliver
      // If order was DELIVERED or CLOSED, but items are no longer fully delivered -> Rollback to CONFIRMED
      if (
        (currentStatus === OrderStatus.DELIVERED ||
          currentStatus === OrderStatus.CLOSED) &&
        newDeliveryStatus !== DeliveryStatus.FULLY_DELIVERED
      ) {
        statusUpdate.status = OrderStatus.CONFIRMED;

        // If it was CLOSED, we might need to be careful about the discount that was applied (written off balance).
        // Since we are reverting to CONFIRMED, the discount remains, effectively "paid" via discount?
        // Or should we reverse the discount?
        // The prompt says "roll back to confirmed". Reversing discount is complex without tracking.
        // For now, we just change status.
      }
      // Auto-Deliver if all items delivered and not already "finished"
      else if (
        newDeliveryStatus === DeliveryStatus.FULLY_DELIVERED &&
        currentStatus !== OrderStatus.CLOSED &&
        currentStatus !== OrderStatus.CANCELLED &&
        currentStatus !== OrderStatus.DELIVERED
      ) {
        statusUpdate.status = OrderStatus.DELIVERED;
      }

      await this.prisma.order.update({
        where: { id: item.order.id },
        data: statusUpdate,
      });

      if (userId)
        await this.auditService.log(userId, 'UPDATE', 'OrderItem', itemId, {
          status: enumStatus,
        });
    }
    return item;
  }

  async attachItemEstimate(
    itemId: number,
    estimateData: any,
    savedEstimateId?: number,
    updateLinePrice?: boolean,
    userId?: number,
    replaceFilledEstimate?: boolean,
  ) {
    if (!itemId || isNaN(itemId) || typeof itemId !== 'number') {
      throw new BadRequestException(
        'A valid numeric order item ID is required',
      );
    }

    const item = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      include: { order: true },
    });

    if (!item) throw new BadRequestException(`Order item #${itemId} not found`);
    assertNotWipingEstimate(item.estimateData, estimateData, replaceFilledEstimate, `"${item.productName || 'This item'}"`);

    let unitPrice = Number(item.unitPrice);
    let lineTotal = Number(item.lineTotal);

    if (updateLinePrice && estimateData) {
      let cost = 0;
      if (
        estimateData.quotedAmount !== undefined &&
        Number(estimateData.quotedAmount) > 0
      ) {
        cost = Number(estimateData.quotedAmount);
      } else if (estimateData.finalCost !== undefined) {
        cost = Number(estimateData.finalCost);
      } else if (estimateData.totalCost !== undefined) {
        cost = Number(estimateData.totalCost);
      }
      if (cost > 0) {
        unitPrice = cost;
        lineTotal = cost * Number(item.quantity || 1);
      }
    }

    const updatedItem = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.orderItem.update({
        where: { id: itemId },
        data: {
          estimateData: estimateData ?? Prisma.DbNull, // [EST-02]
          savedEstimateId: savedEstimateId ?? null,
          unitPrice,
          lineTotal,
        },
        include: {
          product: { include: { category: true } },
          savedEstimate: true,
        },
      });

      if (item.orderId) {
        const allItems = await tx.orderItem.findMany({
          where: { orderId: item.orderId },
        });
        const newItemsTotal = allItems.reduce(
          (sum, it) => sum + Number(it.lineTotal),
          0,
        );
        await tx.order.update({
          where: { id: item.orderId },
          data: {
            totalAmount: Math.max(0, newItemsTotal),
          },
        });
        // Ledger: new total must hit the books in the same transaction [BE-01]
        await this.syncOrderLedger(tx, item.orderId, 'estimate updated');
      }

      return updated;
    });

    if (userId) {
      await this.auditService.log(userId, 'UPDATE', 'OrderItem', itemId, {
        action: 'ATTACH_ESTIMATE',
        savedEstimateId,
        updateLinePrice,
      });
    }

    return updatedItem;
  }
}

/**
 * Did a sync request change this stored payment? Used only for payments the sender may not
 * change; those are never written, so this decides "keep it as is" vs "refuse". It is lenient
 * where clients differ but nothing is really changed: dates may come back up to a day apart
 * (UTC vs Indian day), and a payment stored without an account may come back as Cash. [A-5]
 */
export function paymentChanged(
  stored: { amount: unknown; date: Date; note: string | null; accountId: number | null },
  incoming: { amount: number; date: string; note?: string | null; accountId?: number | null },
): boolean {
  const dayMs = 24 * 60 * 60 * 1000;
  const dateMoved = Math.abs(new Date(stored.date).getTime() - new Date(incoming.date).getTime()) > dayMs + 60 * 60 * 1000;
  return (
    Math.abs(Number(stored.amount) - Number(incoming.amount)) > 0.001 ||
    dateMoved ||
    (stored.note || '').trim() !== (incoming.note || '').trim() ||
    (stored.accountId != null && (incoming.accountId ?? null) !== stored.accountId)
  );
}

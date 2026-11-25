import {
  Injectable,
  OnModuleInit,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { PrismaService } from '../prisma/prisma.service';

import { AuditService } from '../audit/audit.service';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';
import {
  OrderStatus,
  DeliveryStatus,
  PaymentStatus,
  ItemStatus,
  InventoryTransactionType,
} from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service';
import { LedgerService } from '../ledger/ledger.service';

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

  async create(createOrderDto: CreateOrderDto, userId?: number) {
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
    delete orderData.skipGoogleSync;
    delete orderData.paymentAccountId;

    const result = await this.prisma.$transaction(async (tx) => {
      let finalCustomerId = createOrderDto.customerId;

      // 1. Resolve Customer
      // 1. Resolve Customer
      if (isQuickSale && !finalCustomerId && !contactId) {
        // Check if implicit creation requested (Name + Phone provided, not "Walk-In")
        // If customerName provided and isn't Walk-In, we create a new customer
        const isExplicitWalkIn = createOrderDto.customerName === 'Walk-In';
        const isImplicitCreation =
          createOrderDto.customerName && !isExplicitWalkIn;

        if (isImplicitCreation) {
          // Implicit Creation via CustomersService (Handles Contact + Google Sync)
          // Note: This runs outside the current transaction 'tx' because CustomersService uses its own prisma client.
          // This is acceptable for now.
          if (!userId)
            throw new BadRequestException(
              'User ID required for new customer creation',
            );

          const newCustomer = await this.customersService.create(
            {
              name: createOrderDto.customerName!, // Checked above
              phone: createOrderDto.customerPhone,
              skipGoogleSync: createOrderDto.skipGoogleSync,
            },
            userId,
          );

          finalCustomerId = newCustomer.id;
        } else {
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
              estimateData: item.estimateData ?? null,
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

      return fullOrder;
    });

    if (userId) {
      await this.auditService.log(userId, 'CREATE', 'Order', result.id, {
        totalAmount: result.totalAmount,
      });
    }

    // Ledger entries
    try {
      const customerAccount =
        await this.ledgerService.getOrCreateAccountForEntity(
          'CUSTOMER',
          result.customerId!,
          result.customer?.name || 'Walk-In',
          result.customer?.contactId,
        );
      const salesRevenueAccount =
        await this.ledgerService.getSystemAccount('SALES_REVENUE');
      const isConfirmedOrHigher =
        result.status === OrderStatus.CONFIRMED ||
        result.status === OrderStatus.DELIVERED ||
        result.status === OrderStatus.CLOSED;
      if (isConfirmedOrHigher) {
        await this.ledgerService.recordDoubleEntry({
          transactionId: `ORDER-${result.id}`,
          sourceType: 'ORDER',
          sourceId: result.id,
          date: result.orderDate,
          debitAccountId: customerAccount.id,
          creditAccountId: salesRevenueAccount.id,
          amount: Number(result.totalAmount) - Number(result.discount || 0),
          note: `Order #${result.id} created for customer ${result.customer?.name || 'Walk-In'}`,
        });
      }

      // Record any payments created during order creation
      if (result.payments && result.payments.length > 0) {
        const cashAccount = await this.ledgerService.getSystemAccount('CASH');
        for (const p of result.payments) {
          await this.ledgerService.recordDoubleEntry({
            transactionId: `PAYMENT-${p.id}`,
            sourceType: 'PAYMENT',
            sourceId: p.id,
            date: p.date,
            debitAccountId: p.accountId || cashAccount.id,
            creditAccountId: customerAccount.id,
            amount: Number(p.amount),
            note:
              p.note ||
              `Payment of ${p.amount} received for Order #${result.id}`,
          });
        }
      }
    } catch (err) {
      this.logger.error(
        `Failed to record ledger entries for Order #${result.id}: ${err.message}`,
      );
    }

    return result;
  }

  // Helper handling new product creation
  private async processItems(items: any[], tx: any) {
    const processed: any[] = [];
    for (const item of items) {
      let productId = item.productId;
      const productName = item.productName;

      // If no ID but has name, find or create product
      if (!productId && productName) {
        const existing = await tx.product.findFirst({
          where: { name: { equals: productName, mode: 'insensitive' } },
        });

        if (existing) {
          productId = existing.id;
        } else {
          const newProduct = await tx.product.create({
            data: {
              name: productName,
              defaultUnitPrice: item.unitPrice || 0,
              notes: item.description || null,
            },
          });
          productId = newProduct.id;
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

  async findAll(
    view?: string,
    page: number = 1,
    limit: number = 20,
    search?: string,
  ) {
    const isHistory = view === 'history';
    const statusFilter = isHistory
      ? { in: [OrderStatus.CLOSED, OrderStatus.CANCELLED] }
      : { notIn: [OrderStatus.CLOSED, OrderStatus.CANCELLED] };

    const where: any = {
      isDeleted: false,
      status: statusFilter,
    };

    if (search) {
      where.customer = {
        name: { contains: search, mode: 'insensitive' },
      };
    }

    const skip = (page - 1) * limit;

    const [orders, total] = await this.prisma.$transaction([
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
    ]);

    const data = orders.map((order) => this.calculateOrderTotals(order));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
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

  async findOne(idOrOrderNo: number | string) {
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
        payments: { orderBy: { date: 'desc' } },
      },
    });

    if (order) {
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

    return {
      ...order,
      paidAmount: totalPayments,
      advanceAmount: totalPayments, // Backward compatibility for Frontend
      remainingBalance: totalAmount - totalPayments - discount,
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
    delete orderData.skipGoogleSync;
    delete orderData.paymentAccountId;

    const result = await this.prisma.$transaction(async (tx) => {
      // Logic: If status changing to 'closed', calculate balance and set discount
      let discountUpdate = {};
      if (status === 'closed') {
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

      // 2. If items provided, replace them
      if (items) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });

        if (items.length > 0) {
          const processedItems = await this.processItems(items, tx);

          await tx.orderItem.createMany({
            data: processedItems.map((item) => ({
              orderId: id,
              productId: item.productId,
              productName: item.productName,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.lineTotal,
              status: ItemStatus.CONFIRMED,
              estimateData: item.estimateData ?? null,
              savedEstimateId: item.savedEstimateId ?? null,
            })),
          });
        }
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
      return this.calculateOrderTotals(updated);
    });

    if (userId) {
      await this.auditService.log(userId, 'UPDATE', 'Order', id, {
        status: dto.status,
      });
    }

    // Ledger update (Delete old and write new)
    try {
      await this.ledgerService.deleteEntriesForSource('ORDER', id);
      const customerAccount =
        await this.ledgerService.getOrCreateAccountForEntity(
          'CUSTOMER',
          result.customerId!,
          result.customer?.name || 'Walk-In',
          result.customer?.contactId,
        );
      const salesRevenueAccount =
        await this.ledgerService.getSystemAccount('SALES_REVENUE');
      const isConfirmedOrHigher =
        result.status === OrderStatus.CONFIRMED ||
        result.status === OrderStatus.DELIVERED ||
        result.status === OrderStatus.CLOSED;
      if (isConfirmedOrHigher) {
        await this.ledgerService.recordDoubleEntry({
          transactionId: `ORDER-${result.id}`,
          sourceType: 'ORDER',
          sourceId: result.id,
          date: result.orderDate,
          debitAccountId: customerAccount.id,
          creditAccountId: salesRevenueAccount.id,
          amount: Number(result.totalAmount) - Number(result.discount || 0),
          note: `Order #${result.id} updated/confirmed for customer ${result.customer?.name || 'Walk-In'}`,
        });
      }
    } catch (err) {
      this.logger.error(
        `Failed to update ledger entries for Order #${id}: ${err.message}`,
      );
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
    const payment = await this.prisma.payment.create({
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
    if (userId) {
      await this.auditService.log(userId, 'CREATE', 'Payment', payment.id, {
        orderId,
        amount,
      });
    }

    // Ledger payment entry
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { customer: true },
      });
      if (order) {
        const customerAccount =
          await this.ledgerService.getOrCreateAccountForEntity(
            'CUSTOMER',
            order.customerId!,
            order.customer?.name || 'Walk-In',
            order.customer?.contactId,
          );
        const cashAccount = await this.ledgerService.getSystemAccount('CASH');
        await this.ledgerService.recordDoubleEntry({
          transactionId: `PAYMENT-${payment.id}`,
          sourceType: 'PAYMENT',
          sourceId: payment.id,
          date: payment.date,
          debitAccountId: payment.accountId || cashAccount.id,
          creditAccountId: customerAccount.id,
          amount: Number(payment.amount),
          note:
            payment.note ||
            `Payment of ${payment.amount} received for Order #${orderId}`,
        });
      }
    } catch (err) {
      this.logger.error(
        `Failed to record payment ledger entry for Payment #${payment.id}: ${err.message}`,
      );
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
    // Get existing payments to delete their ledger entries later
    const existingPayments = await this.prisma.payment.findMany({
      where: { orderId },
      select: { id: true },
    });
    const existingPaymentIds = existingPayments.map((p) => p.id);

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Get existing payment IDs
      const existing = await tx.payment.findMany({
        where: { orderId },
        select: { id: true },
      });
      const existingIds = new Set(existing.map((p) => p.id));

      const incomingIds = new Set(
        payments.filter((p) => p.id).map((p) => p.id),
      );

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

      return { success: true };
    });
    if (userId) {
      await this.auditService.log(userId, 'UPDATE', 'Payment', orderId, {
        action: 'SYNC_PAYMENTS',
      });
    }

    // Ledger update for all synced payments
    try {
      // Clear old entries
      for (const pid of existingPaymentIds) {
        await this.ledgerService.deleteEntriesForSource('PAYMENT', pid);
      }

      // Re-record entries for current payments
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { customer: true },
      });
      if (order) {
        const customerAccount =
          await this.ledgerService.getOrCreateAccountForEntity(
            'CUSTOMER',
            order.customerId!,
            order.customer?.name || 'Walk-In',
            order.customer?.contactId,
          );
        const cashAccount = await this.ledgerService.getSystemAccount('CASH');

        const allPayments = await this.prisma.payment.findMany({
          where: { orderId },
        });

        for (const p of allPayments) {
          await this.ledgerService.recordDoubleEntry({
            transactionId: `PAYMENT-${p.id}`,
            sourceType: 'PAYMENT',
            sourceId: p.id,
            date: p.date,
            debitAccountId: p.accountId || cashAccount.id,
            creditAccountId: customerAccount.id,
            amount: Number(p.amount),
            note:
              p.note || `Payment of ${p.amount} received for Order #${orderId}`,
          });
        }
      }
    } catch (err) {
      this.ledgerService.deleteEntriesForSource('PAYMENT', 0).catch(() => {}); // Dummy to make catch safe
      this.logger.error(
        `Failed to sync payment ledger entries for Order #${orderId}: ${err.message}`,
      );
    }

    return result;
  }

  async remove(id: number, userId?: number) {
    const result = await this.prisma.order.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    if (userId) {
      await this.auditService.log(userId, 'DELETE', 'Order', id);
    }

    // Ledger deletion
    try {
      await this.ledgerService.deleteEntriesForSource('ORDER', id);

      const payments = await this.prisma.payment.findMany({
        where: { orderId: id },
      });
      for (const p of payments) {
        await this.ledgerService.deleteEntriesForSource('PAYMENT', p.id);
      }
    } catch (err) {
      this.logger.error(
        `Failed to remove ledger entries for Order #${id}: ${err.message}`,
      );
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

    const updatedItem = await this.prisma.orderItem.update({
      where: { id: itemId },
      data: {
        estimateData: estimateData ?? null,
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
      const allItems = await this.prisma.orderItem.findMany({
        where: { orderId: item.orderId },
      });
      const newItemsTotal = allItems.reduce(
        (sum, it) => sum + Number(it.lineTotal),
        0,
      );
      await this.prisma.order.update({
        where: { id: item.orderId },
        data: {
          totalAmount: Math.max(0, newItemsTotal),
        },
      });

      try {
        await this.ledgerService.deleteEntriesForSource('ORDER', item.orderId);
        const order = await this.prisma.order.findUnique({
          where: { id: item.orderId },
          include: { customer: true },
        });
        if (order && order.customerId) {
          const customerAccount =
            await this.ledgerService.getOrCreateAccountForEntity(
              'CUSTOMER',
              order.customerId,
              order.customer?.name || 'Walk-In',
              order.customer?.contactId,
            );
          const salesRevenueAccount =
            await this.ledgerService.getSystemAccount('SALES_REVENUE');
          const isConfirmedOrHigher =
            order.status === OrderStatus.CONFIRMED ||
            order.status === OrderStatus.DELIVERED ||
            order.status === OrderStatus.CLOSED;
          if (isConfirmedOrHigher) {
            await this.ledgerService.recordDoubleEntry({
              transactionId: `ORDER-${order.id}`,
              sourceType: 'ORDER',
              sourceId: order.id,
              date: order.orderDate,
              debitAccountId: customerAccount.id,
              creditAccountId: salesRevenueAccount.id,
              amount: Number(order.totalAmount) - Number(order.discount || 0),
              note: `Order #${order.id} estimate updated for customer ${order.customer?.name || 'Walk-In'}`,
            });
          }
        }
      } catch (err) {
        this.logger.error(
          'Failed to sync ledger on estimate price update',
          err,
        );
      }
    }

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

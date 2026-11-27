import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCOUNT_VIEW_SELECT,
  accountView,
  assertCanChangeRecord,
  canChangeRecord,
  loadActor,
} from '../auth/record-access';
import { Prisma } from '@prisma/client';
import { LedgerService } from '../ledger/ledger.service';
import {
  isUniqueViolationOn,
  normalizeIdempotencyKey,
} from '../common/idempotency';

@Injectable()
export class ExpensesService {
  constructor(
    private prisma: PrismaService,
    private ledgerService: LedgerService,
  ) {}

  async createCategory(name: string) {
    try {
      return await this.prisma.expenseCategory.create({
        data: { name },
      });
    } catch (error) {
      if (error.code === 'P2002') {
        throw new ConflictException('Category with this name already exists');
      }
      throw error;
    }
  }

  async findAllCategories() {
    // expenseCount lets the app put the most-used categories first; the web ignores it
    const categories = await this.prisma.expenseCategory.findMany({
      include: { _count: { select: { expenses: true } } },
    });
    return categories.map(({ _count, ...c }) => ({
      ...c,
      expenseCount: _count.expenses,
    }));
  }

  // Payees deprecated -> Using ContactsService directly for management.
  // Expense creation will use recipientId.

  async createExpense(
    userId: number | undefined,
    data: {
      amount: number;
      categoryId: number;
      description?: string;
      recipientName?: string;
      contactId?: number;
      recipientId?: number;
      paymentMethod?: string;
      date?: Date | string;
      paymentAccountId?: number;
    },
    idempotencyKey?: string,
  ) {
    // Duplicate protection: a retried / double-tapped save with the same key returns the
    // expense the first request created. A same-instant race hits the unique index. [EXP-04]
    const key = normalizeIdempotencyKey(idempotencyKey);
    if (key) {
      const existing = await this.findByIdempotencyKey(key);
      if (existing) return existing;
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const recipientId = await this.resolveRecipientId(tx, data, userId);
        const created = await tx.expense.create({
          data: {
            amount: data.amount,
            categoryId: data.categoryId,
            description: data.description,
            recipientId,
            method: data.paymentMethod || 'CASH',
            date: data.date ? new Date(data.date) : new Date(),
            createdById: userId,
            idempotencyKey: key,
          },
          include: {
            category: true,
            recipient: {
              include: { contact: true },
            },
          },
        });

        // Ledger entry in the same transaction [BE-12]
        await this.writeExpenseLedger(tx, created, data.paymentAccountId);
        return created;
      });
    } catch (err) {
      if (key && isUniqueViolationOn(err, 'idempotency_key')) {
        const existing = await this.findByIdempotencyKey(key);
        if (existing) return existing;
      }
      throw err;
    }
  }

  private findByIdempotencyKey(key: string) {
    return this.prisma.expense.findUnique({
      where: { idempotencyKey: key },
      include: { category: true, recipient: { include: { contact: true } } },
    });
  }

  /**
   * A typed payee name becomes a Recipient (matched case-insensitively, created if new);
   * otherwise use the given recipientId. Runs in the caller's transaction so a failed
   * save doesn't leave a stray recipient behind.
   */
  private async resolveRecipientId(
    tx: Prisma.TransactionClient,
    data: { recipientName?: string; recipientId?: number | null; contactId?: number | null },
    userId?: number,
  ): Promise<number | null | undefined> {
    if (!data.recipientName) return data.recipientId;
    let recipient = await tx.recipient.findFirst({
      where: { name: { equals: data.recipientName, mode: 'insensitive' } },
    });
    if (!recipient) {
      recipient = await tx.recipient.create({
        data: {
          userId: userId || 1, // same fallback as before when there's no user context
          name: data.recipientName,
          contactId: data.contactId || undefined, // Link if provided
        },
      });
    }
    return recipient.id;
  }

  async findAllExpenses(
    params?: {
      skip?: number;
      take?: number;
      where?: Prisma.ExpenseWhereInput;
      orderBy?: Prisma.ExpenseOrderByWithRelationInput;
    },
    viewerId?: number,
  ) {
    const { skip, take, where, orderBy } = params || {};
    const expenses = await this.prisma.expense.findMany({
      skip,
      take,
      where,
      orderBy,
      include: {
        category: true,
        recipient: true,
        createdBy: { select: { username: true } },
      },
    });
    if (expenses.length === 0) return expenses;

    // The account each was paid from lives on its ledger credit entry (EXP-01); one query for all
    const credits = await this.prisma.ledgerEntry.findMany({
      where: {
        sourceType: 'EXPENSE',
        sourceId: { in: expenses.map((e) => e.id) },
        credit: { gt: 0 },
      },
      select: { sourceId: true, accountId: true },
    });
    const accountByExpense = new Map(
      credits.map((c) => [c.sourceId, c.accountId]),
    );
    const accounts = await this.prisma.ledgerAccount.findMany({
      where: { id: { in: [...new Set(credits.map((c) => c.accountId))] } },
      select: ACCOUNT_VIEW_SELECT,
    });
    const accountById = new Map(accounts.map((a) => [a.id, accountView(a)]));
    const actor = viewerId ? await loadActor(this.prisma, viewerId) : null;
    return expenses.map(({ createdBy, ...e }) => {
      const paymentAccountId = accountByExpense.get(e.id) ?? null;
      return {
        ...e,
        paymentAccountId,
        // Every user sees the account and who recorded it; only they or the owner may change it [A-4, A-5]
        paymentAccount: paymentAccountId ? accountById.get(paymentAccountId) ?? null : null,
        recordedBy: createdBy?.username ?? null,
        ...(viewerId ? { canEdit: canChangeRecord(actor, e.createdById) } : {}),
      };
    });
  }

  async findOne(id: number, viewerId?: number) {
    const found = await this.prisma.expense.findUnique({
      where: { id },
      include: {
        category: true,
        recipient: true,
        createdBy: { select: { username: true } },
      },
    });
    if (!found) return found;
    const { createdBy, ...expense } = found;
    // Expose the account it was paid from so edit forms can preload it [EXP-01]
    const paymentAccountId = await this.findExpensePaymentAccountId(id);
    const account = paymentAccountId
      ? await this.prisma.ledgerAccount.findUnique({ where: { id: paymentAccountId }, select: ACCOUNT_VIEW_SELECT })
      : null;
    const actor = viewerId ? await loadActor(this.prisma, viewerId) : null;
    return {
      ...expense,
      paymentAccountId,
      paymentAccount: accountView(account),
      recordedBy: createdBy?.username ?? null,
      ...(viewerId ? { canEdit: canChangeRecord(actor, expense.createdById) } : {}),
    };
  }

  /** 404 if missing, 403 unless the user recorded it or is the owner. [A-5] */
  private async assertCanChange(id: number, userId?: number) {
    const expense = await this.prisma.expense.findUnique({
      where: { id },
      select: { createdById: true, createdBy: { select: { username: true } } },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    assertCanChangeRecord(await loadActor(this.prisma, userId), expense, 'expense');
  }

  /** The account an expense was paid from = the account on its ledger credit entry. */
  private async findExpensePaymentAccountId(
    expenseId: number,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<number | null> {
    const entry = await db.ledgerEntry.findFirst({
      where: { sourceType: 'EXPENSE', sourceId: expenseId, credit: { gt: 0 } },
      select: { accountId: true },
    });
    return entry?.accountId ?? null;
  }

  /**
   * Debit the expense-category account, credit the account it was paid from (Cash if none).
   * Runs inside the caller's transaction; errors propagate. [BE-12]
   */
  private async writeExpenseLedger(
    tx: Prisma.TransactionClient,
    expense: {
      id: number;
      date: Date;
      amount: Prisma.Decimal;
      description: string | null;
      category: { name: string };
    },
    paymentAccountId?: number | null,
  ) {
    const creditAccountId =
      paymentAccountId ||
      (await this.ledgerService.getSystemAccount('CASH', tx)).id;
    const accountName = `Expense Category: ${expense.category.name}`;
    let expenseAccount = await tx.ledgerAccount.findFirst({
      where: { name: accountName },
    });
    if (!expenseAccount) {
      expenseAccount = await tx.ledgerAccount.create({
        data: {
          name: accountName,
          type: 'EXPENSE',
          subType: 'GENERAL_EXPENSE',
        },
      });
    }
    await this.ledgerService.recordDoubleEntry(
      {
        transactionId: `EXPENSE-${expense.id}`,
        sourceType: 'EXPENSE',
        sourceId: expense.id,
        date: expense.date,
        debitAccountId: expenseAccount.id,
        creditAccountId,
        amount: Number(expense.amount),
        note:
          expense.description ||
          `Expense of ${expense.amount} under ${expense.category.name}`,
      },
      tx,
    );
  }

  async updateExpense(id: number, data: any, userId?: number) {
    await this.assertCanChange(id, userId);
    // Sanitize payload for Prisma
    const updateData: Prisma.ExpenseUpdateInput = {
      amount: data.amount,
      category: data.categoryId
        ? { connect: { id: data.categoryId } }
        : undefined,
      description: data.description,
      method: data.paymentMethod,
      date: data.date ? new Date(data.date) : undefined,
      updatedBy: userId ? { connect: { id: userId } } : undefined,
    };

    // Remove undefined keys
    Object.keys(updateData).forEach(
      (key) => updateData[key] === undefined && delete updateData[key],
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      // Keep the account it was paid from unless the client sends a new one. The expense row
      // doesn't store the account; it lives on the ledger credit entry. [EXP-01]
      const creditAccountId =
        data.paymentAccountId ??
        (await this.findExpensePaymentAccountId(id, tx));

      const recipientId = await this.resolveRecipientId(tx, data, userId);
      if (recipientId) updateData.recipient = { connect: { id: recipientId } };
      // An explicit null with no name = "no payee" (the app's Remove payee); absent = keep it
      else if (data.recipientId === null && !data.recipientName)
        updateData.recipient = { disconnect: true };

      const result = await tx.expense.update({
        where: { id },
        data: updateData,
        include: {
          category: true,
          recipient: {
            include: { contact: true },
          },
        },
      });

      // Ledger: rewrite in the same transaction [BE-12]
      await this.ledgerService.deleteEntriesForSource('EXPENSE', id, tx);
      await this.writeExpenseLedger(tx, result, creditAccountId);
      return result;
    });

    return updated;
  }

  async removeExpense(id: number, userId?: number) {
    // Hard delete or soft? Original code was delete.
    // If we want audit, we might just track the deletion action or switch to soft delete.
    // Given the prompt "edited by", maybe we should keep hard delete or update.
    // Schema has no isDeleted for Expense? Let's check schema.
    // Schema had no isDeleted for Expense in my previous read (lines 238-256).
    // So hard delete. We can't set updatedById on a deleted record.
    // So logging audit is the only way, but user asked for "edited by" field on record.
    // If deleted, record is gone.
    // I'll just keep standard delete and maybe log it if AuditService was used here (it's not injected yet).
    // Since AuditService isn't injected, I'll just ignore userId for remove unless I switch to soft delete.
    await this.assertCanChange(id, userId);
    const deleted = await this.prisma.$transaction(async (tx) => {
      // Ledger first: if the expense is in a closed books period this throws and nothing is deleted [BE-12]
      await this.ledgerService.deleteEntriesForSource('EXPENSE', id, tx);
      return tx.expense.delete({ where: { id } });
    });

    return deleted;
  }

  async getExpenseAnalytics(params: {
    fromStr: string;
    toStr: string;
    categoryId?: number;
    paymentMethod?: string;
    timeframe?: 'day' | 'week' | 'month';
  }) {
    const timeframe = params.timeframe || 'day';
    const from = new Date(params.fromStr + 'T00:00:00.000Z');
    const to = new Date(params.toStr + 'T23:59:59.999Z');

    // Compute previous period of identical duration for comparison
    const durationMs = Math.max(1, to.getTime() - from.getTime());
    const prevTo = new Date(from.getTime() - 1);
    const prevFrom = new Date(prevTo.getTime() - durationMs);

    const where: Prisma.ExpenseWhereInput = {
      date: { gte: from, lte: to },
    };

    if (params.categoryId) {
      where.categoryId = params.categoryId;
    }

    if (params.paymentMethod && params.paymentMethod !== 'All') {
      where.method = params.paymentMethod;
    }

    const prevWhere: Prisma.ExpenseWhereInput = {
      date: { gte: prevFrom, lte: prevTo },
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.paymentMethod && params.paymentMethod !== 'All'
        ? { method: params.paymentMethod }
        : {}),
    };

    // Parallel fetch: current expenses & previous period sum
    const [expenses, prevExpenses] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        include: {
          category: true,
          recipient: true,
        },
        orderBy: { date: 'asc' },
      }),
      this.prisma.expense.findMany({
        where: prevWhere,
        select: { amount: true },
      }),
    ]);

    const prevPeriodTotal = prevExpenses.reduce(
      (sum, e) => sum + Number(e.amount),
      0,
    );

    let totalExpenses = 0;
    const categoryMap = new Map<
      string,
      { id: number; name: string; amount: number; count: number }
    >();
    const methodMap = new Map<
      string,
      { method: string; amount: number; count: number }
    >();
    const recipientMap = new Map<
      string,
      {
        id?: number;
        name: string;
        amount: number;
        count: number;
        latestDate: string;
      }
    >();
    const trendMap = new Map<
      string,
      { total: number; count: number; categories: Record<string, number> }
    >();

    const getBucketKey = (date: Date) => {
      const d = new Date(date);
      if (timeframe === 'month') return d.toISOString().slice(0, 7); // YYYY-MM
      if (timeframe === 'week') {
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d);
        monday.setDate(diff);
        return monday.toISOString().slice(0, 10); // YYYY-MM-DD
      }
      return d.toISOString().slice(0, 10); // YYYY-MM-DD
    };

    expenses.forEach((expense) => {
      const amount = Number(expense.amount);
      totalExpenses += amount;

      // Trend
      const bucketKey = getBucketKey(expense.date);
      if (!trendMap.has(bucketKey)) {
        trendMap.set(bucketKey, { total: 0, count: 0, categories: {} });
      }
      const bucket = trendMap.get(bucketKey)!;
      bucket.total += amount;
      bucket.count += 1;
      const catName = expense.category?.name || 'Uncategorized';
      bucket.categories[catName] = (bucket.categories[catName] || 0) + amount;

      // Category breakdown
      const catId = expense.categoryId;
      if (!categoryMap.has(catName)) {
        categoryMap.set(catName, {
          id: catId,
          name: catName,
          amount: 0,
          count: 0,
        });
      }
      const catData = categoryMap.get(catName)!;
      catData.amount += amount;
      catData.count += 1;

      // Payment method
      const method = expense.method || 'CASH';
      if (!methodMap.has(method)) {
        methodMap.set(method, { method, amount: 0, count: 0 });
      }
      const methodData = methodMap.get(method)!;
      methodData.amount += amount;
      methodData.count += 1;

      // Recipient
      const recipientName = expense.recipient?.name || 'Direct / Miscellaneous';
      const dateStr = expense.date.toISOString().slice(0, 10);
      if (!recipientMap.has(recipientName)) {
        recipientMap.set(recipientName, {
          id: expense.recipientId || undefined,
          name: recipientName,
          amount: 0,
          count: 0,
          latestDate: dateStr,
        });
      }
      const recipientData = recipientMap.get(recipientName)!;
      recipientData.amount += amount;
      recipientData.count += 1;
      if (dateStr > recipientData.latestDate) {
        recipientData.latestDate = dateStr;
      }
    });

    const totalTransactions = expenses.length;
    const averageExpense =
      totalTransactions > 0 ? totalExpenses / totalTransactions : 0;
    const diff = totalExpenses - prevPeriodTotal;
    const percentageChange =
      prevPeriodTotal > 0 ? (diff / prevPeriodTotal) * 100 : null;
    const daysCount = Math.max(
      1,
      Math.round(durationMs / (1000 * 60 * 60 * 24)) + 1,
    );
    const dailyAverage = totalExpenses / daysCount;

    // Sort categories
    const byCategory = Array.from(categoryMap.values())
      .map((c) => ({
        ...c,
        percentage: totalExpenses > 0 ? (c.amount / totalExpenses) * 100 : 0,
        averageAmount: c.count > 0 ? c.amount / c.count : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    // Sort methods
    const byPaymentMethod = Array.from(methodMap.values())
      .map((m) => ({
        ...m,
        percentage: totalExpenses > 0 ? (m.amount / totalExpenses) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    // Sort recipients
    const topRecipients = Array.from(recipientMap.values())
      .map((r) => ({
        ...r,
        percentage: totalExpenses > 0 ? (r.amount / totalExpenses) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    // High value expenses (top 10 largest)
    const highValueExpenses = [...expenses]
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 10)
      .map((e) => ({
        id: e.id,
        amount: Number(e.amount),
        date: e.date,
        description: e.description,
        categoryName: e.category?.name || 'Uncategorized',
        recipientName: e.recipient?.name || 'Direct / Miscellaneous',
        method: e.method,
      }));

    const topCategory = byCategory.length > 0 ? byCategory[0] : null;
    const topRecipient = topRecipients.length > 0 ? topRecipients[0] : null;

    return {
      summary: {
        totalExpenses,
        totalTransactions,
        averageExpense,
        prevPeriodTotal,
        percentageChange,
        dailyAverage,
        daysCount,
        topCategory: topCategory
          ? {
              name: topCategory.name,
              amount: topCategory.amount,
              percentage: topCategory.percentage,
            }
          : null,
        topRecipient: topRecipient
          ? {
              name: topRecipient.name,
              amount: topRecipient.amount,
              percentage: topRecipient.percentage,
            }
          : null,
      },
      trend: Array.from(trendMap.entries())
        .map(([date, data]) => ({
          date,
          amount: data.total,
          count: data.count,
          categories: data.categories,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      byCategory,
      byPaymentMethod,
      topRecipients,
      highValueExpenses,
    };
  }
}

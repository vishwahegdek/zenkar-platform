import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  Headers,
} from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { Prisma } from '@prisma/client';

import { CreateExpenseDto } from './dto/create-expense.dto';
import { CreateCategoryDto } from './dto/create-category.dto';

import {
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiHeader,
} from '@nestjs/swagger';

@ApiTags('expenses')
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new expense' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Client-generated unique key (e.g. a UUID per expense form). Repeating a request with the same key returns the expense created by the first one instead of creating a duplicate. [EXP-04]',
  })
  create(
    @Req() req,
    @Body() createExpenseDto: CreateExpenseDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.expensesService.createExpense(
      req.user?.userId,
      createExpenseDto,
      idempotencyKey,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Filter expenses' })
  @ApiQuery({ name: 'categoryId', required: false, type: Number })
  @ApiQuery({ name: 'from', required: false, type: Date })
  @ApiQuery({ name: 'date', required: false, type: Date })
  findAll(
    @Req() req,
    @Query('categoryId') categoryId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('date') date?: string,
    @Query('search') search?: string,
  ) {
    const where: Prisma.ExpenseWhereInput = {};

    if (categoryId) {
      where.categoryId = parseInt(categoryId);
    }

    if (date) {
      where.date = new Date(date);
    } else if (from || to) {
      where.date = {};
      if (from) where.date.gte = new Date(from);
      if (to) where.date.lte = new Date(to);
    } // else default is ALL time if no params, but frontend will default to Today.

    if (search) {
      const searchLower = search.toLowerCase();
      // Since Prisma search on relations can be tricky with OR, we might need advanced filtering or just simple contains on Description.
      // For now, let's search description. Relation search (Recipient/Labourer name) requires joined filtering which Prisma supports via 'some'.
      where.OR = [
        { description: { contains: search, mode: 'insensitive' } },
        { recipient: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    return this.expensesService.findAllExpenses(
      { where, orderBy: { updatedAt: 'desc' } },
      req.user?.userId,
    );
  }

  @Get('categories')
  findAllCategories() {
    return this.expensesService.findAllCategories();
  }

  @Post('categories')
  createCategory(@Body() body: CreateCategoryDto) {
    return this.expensesService.createCategory(body.name);
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Get expense analytics' })
  @ApiQuery({ name: 'from', required: true, type: String })
  @ApiQuery({ name: 'to', required: true, type: String })
  @ApiQuery({ name: 'categoryId', required: false, type: Number })
  @ApiQuery({ name: 'paymentMethod', required: false, type: String })
  @ApiQuery({ name: 'timeframe', required: false, enum: ['day', 'week', 'month'] })
  getAnalytics(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('categoryId') categoryId?: string,
    @Query('paymentMethod') paymentMethod?: string,
    @Query('timeframe') timeframe?: 'day' | 'week' | 'month',
  ) {
    return this.expensesService.getExpenseAnalytics({
      fromStr: from,
      toStr: to,
      categoryId: categoryId ? parseInt(categoryId) : undefined,
      paymentMethod,
      timeframe,
    });
  }

  // Payee endpoints moved to ContactsController

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req) {
    return this.expensesService.findOne(+id, req.user?.userId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateExpenseDto: Prisma.ExpenseUpdateInput,
    @Req() req,
  ) {
    return this.expensesService.updateExpense(
      +id,
      updateExpenseDto,
      req.user?.userId,
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req) {
    return this.expensesService.removeExpense(+id, req.user?.userId);
  }
}

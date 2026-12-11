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
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import {
  ApiHeader,
  ApiQuery,
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
} from '@nestjs/swagger';
import { SyncPaymentsDto } from './dto/sync-payments.dto';
import { NotFoundException, BadRequestException } from '@nestjs/common';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  private async resolveId(idOrOrderNo: string): Promise<number> {
    const parsedId = parseInt(idOrOrderNo, 10);
    // If it's purely a number
    if (!isNaN(parsedId) && String(parsedId) === idOrOrderNo) {
      return parsedId;
    }
    const order = await this.ordersService.findOne(idOrOrderNo);
    if (!order) throw new NotFoundException(`Order ${idOrOrderNo} not found`);
    return order.id;
  }

  @Post()
  @ApiOperation({ summary: 'Create a new order' })
  @ApiResponse({
    status: 201,
    description: 'The order has been successfully created.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Client-generated unique key (e.g. a UUID per order form). Repeating a request with the same key returns the order created by the first one instead of creating a duplicate.',
  })
  create(
    @Body() createOrderDto: CreateOrderDto,
    @Req() req,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.createIdempotent(
      createOrderDto,
      req.user?.userId,
      idempotencyKey,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Retrieve all orders' })
  @ApiResponse({ status: 200, description: 'List of all orders.' })
  @ApiQuery({
    name: 'filter',
    required: false,
    description:
      'Chip filter: All, Enquired, Confirmed, Production, Ready, Delivered, Closed, Cancelled (case-insensitive)',
  })
  findAll(
    @Query('view') view: string,
    @Query('page') page: string,
    @Query('limit') limit: string,
    @Query('search') search: string,
    @Query('filter') filter?: string,
  ) {
    return this.ordersService.findAll(
      view,
      +page || 1,
      +limit || 20,
      search,
      filter,
    );
  }

  @Get('dues')
  @ApiOperation({ summary: 'Customers with unpaid balances: due now (delivered) and on delivery [O-1]' })
  findDues() {
    return this.ordersService.findDues();
  }

  @Get('production/items')
  getProductionItems(
    @Query('categoryId') categoryId: string,
    @Query('productId') productId?: string,
  ) {
    if (!categoryId) {
      // Return empty or fail? User said "Upon selecting a category..." implies filtered view.
      // Return empty array if not selected
      return [];
    }
    return this.ordersService.findProductionItems(
      +categoryId,
      productId ? +productId : undefined,
    );
  }

  @Patch('items/:itemId/status')
  @ApiOperation({ summary: 'Update order item status' })
  updateItemStatus(
    @Param('itemId') itemId: string,
    @Body('status') status: string,
    @Req() req,
  ) {
    return this.ordersService.updateItemStatus(
      +itemId,
      status,
      req.user?.userId,
    );
  }

  @Patch('items/:itemId/estimate')
  @ApiOperation({ summary: 'Attach or update order item estimate' })
  attachItemEstimate(
    @Param('itemId') itemId: string,
    @Body()
    body: {
      estimateData: any;
      savedEstimateId?: number;
      updateLinePrice?: boolean;
      replaceFilledEstimate?: boolean;
    },
    @Req() req,
  ) {
    const id = Number(itemId);
    if (!id || isNaN(id)) {
      throw new BadRequestException(
        `Valid numeric order item ID is required (received: "${itemId}")`,
      );
    }
    return this.ordersService.attachItemEstimate(
      id,
      body.estimateData,
      body.savedEstimateId,
      body.updateLinePrice,
      req.user?.userId,
      body.replaceFilledEstimate,
    );
  }

  @Get(':idOrOrderNo')
  @ApiOperation({ summary: 'Retrieve a specific order by ID or Order Number' })
  @ApiResponse({ status: 200, description: 'The order details.' })
  @ApiResponse({ status: 404, description: 'Order not found.' })
  findOne(@Param('idOrOrderNo') idOrOrderNo: string, @Req() req) {
    return this.ordersService.findOne(idOrOrderNo, req.user?.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an order' })
  @ApiResponse({ status: 200, description: 'The updated order.' })
  async update(
    @Param('id') id: string,
    @Body() updateOrderDto: UpdateOrderDto,
    @Req() req,
  ) {
    const orderId = await this.resolveId(id);
    return this.ordersService.update(orderId, updateOrderDto, req.user?.userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete (soft delete) an order' })
  @ApiResponse({ status: 200, description: 'Order successfully deleted.' })
  async remove(@Param('id') id: string, @Req() req) {
    const orderId = await this.resolveId(id);
    return this.ordersService.remove(orderId, req.user?.userId);
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Add a payment to an order' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        amount: { type: 'number' },
        method: { type: 'string', example: 'CASH' },
        date: { type: 'string' },
        note: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Payment added successfully.' })
  async addPayment(
    @Param('id') id: string,
    @Body()
    body: {
      amount: number;
      method?: string;
      date: string;
      note?: string;
      accountId?: number;
    },
    @Req() req,
  ) {
    const orderId = await this.resolveId(id);
    return this.ordersService.addPayment(
      orderId,
      +body.amount,
      body.method || 'CASH',
      new Date(body.date),
      body.note,
      body.accountId,
      req.user?.userId,
    );
  }

  @Patch(':id/payments')
  @ApiOperation({ summary: 'Sync/Replace all payments for an order' })
  @ApiResponse({ status: 200, description: 'Payments synced successfully.' })
  async syncPayments(
    @Param('id') id: string,
    @Body() body: SyncPaymentsDto,
    @Req() req,
  ) {
    const orderId = await this.resolveId(id);
    return this.ordersService.syncPayments(
      orderId,
      body.payments,
      req.user?.userId,
    );
  }

  @Get(':id/gst-invoice')
  @ApiOperation({ summary: 'Get GST Invoice for order' })
  async getGstInvoice(@Param('id') id: string) {
    const orderId = await this.resolveId(id);
    return this.ordersService.getGstInvoice(orderId);
  }

  @Post(':id/gst-invoice')
  @ApiOperation({ summary: 'Create/Update GST Invoice' })
  async upsertGstInvoice(
    @Param('id') id: string,
    @Body() body: any,
    @Req() req,
  ) {
    const orderId = await this.resolveId(id);
    return this.ordersService.upsertGstInvoice(orderId, body, req.user?.userId);
  }
}

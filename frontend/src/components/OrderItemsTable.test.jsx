import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import OrderItemsTable from './OrderItemsTable';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(() => ({ data: [], isLoading: false })),
}));

describe('OrderItemsTable Component', () => {
  it('renders Autocomplete input when item has no productId (unlocked)', () => {
    const items = [
      { productName: '', productId: null, quantity: 1, unitPrice: 0, lineTotal: 0 }
    ];

    render(
      <OrderItemsTable
        items={items}
        calculateTotal={() => 0}
        handleItemChange={vi.fn()}
        handleChangeProduct={vi.fn()}
        handleProductSelect={vi.fn()}
        removeItem={vi.fn()}
        addItem={vi.fn()}
      />
    );

    expect(screen.getByPlaceholderText('Select Product')).toBeInTheDocument();
  });

  it('renders locked product name and Change button when item has productId', () => {
    const items = [
      { productName: 'Teak Door', productId: 10, quantity: 2, unitPrice: 5000, lineTotal: 10000 }
    ];
    const handleChangeProduct = vi.fn();

    render(
      <OrderItemsTable
        items={items}
        calculateTotal={() => 10000}
        handleItemChange={vi.fn()}
        handleChangeProduct={handleChangeProduct}
        handleProductSelect={vi.fn()}
        removeItem={vi.fn()}
        addItem={vi.fn()}
      />
    );

    expect(screen.queryByPlaceholderText('Select Product')).not.toBeInTheDocument();
    expect(screen.getByText('Teak Door')).toBeInTheDocument();
    const changeBtn = screen.getByRole('button', { name: /Change/i });
    expect(changeBtn).toBeInTheDocument();

    fireEvent.click(changeBtn);
    expect(handleChangeProduct).toHaveBeenCalledWith(0);
  });

  it('highlights row in red when marked invalid', () => {
    const items = [
      { productName: 'Incomplete', productId: null, quantity: 1, unitPrice: 0, lineTotal: 0 }
    ];

    const { container } = render(
      <OrderItemsTable
        items={items}
        calculateTotal={() => 0}
        handleItemChange={vi.fn()}
        handleChangeProduct={vi.fn()}
        handleProductSelect={vi.fn()}
        removeItem={vi.fn()}
        addItem={vi.fn()}
        isItemInvalid={() => true}
      />
    );

    const row = container.querySelector('.bg-red-100');
    expect(row).toBeInTheDocument();
  });
});


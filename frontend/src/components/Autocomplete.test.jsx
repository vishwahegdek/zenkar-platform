import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Autocomplete from './Autocomplete';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useQuery } from '@tanstack/react-query';

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
}));

describe('Autocomplete Component', () => {
  const mockSuggestions = [
    { id: 10, name: 'Teak Door', defaultUnitPrice: 15000, category: { name: 'Doors & Frames' } },
    { id: 11, name: 'Plywood Sheet', defaultUnitPrice: 1200, category: { name: 'General' } },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders input with value and placeholder', () => {
    useQuery.mockReturnValue({ data: [], isLoading: false });

    render(
      <Autocomplete
        value="Teak"
        placeholder="Select Product"
        endpoint="/products"
        onChange={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Select Product');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('Teak');
  });

  it('opens dropdown on focus and typing, and renders suggestions', () => {
    useQuery.mockReturnValue({ data: mockSuggestions, isLoading: false });

    render(
      <Autocomplete
        value="Teak"
        placeholder="Select Product"
        endpoint="/products"
        onChange={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Select Product');
    fireEvent.focus(input);

    expect(screen.getByText('Teak Door')).toBeInTheDocument();
    expect(screen.getByText('Plywood Sheet')).toBeInTheDocument();
  });

  it('calls onSelect and closes dropdown upon item selection via pointerdown', () => {
    useQuery.mockReturnValue({ data: mockSuggestions, isLoading: false });
    const onSelectMock = vi.fn();
    const onChangeMock = vi.fn();

    render(
      <Autocomplete
        value="Teak"
        placeholder="Select Product"
        endpoint="/products"
        onSelect={onSelectMock}
        onChange={onChangeMock}
      />
    );

    const input = screen.getByPlaceholderText('Select Product');
    fireEvent.focus(input);

    const item = screen.getByText('Teak Door');
    fireEvent.pointerDown(item);

    expect(onSelectMock).toHaveBeenCalledWith(mockSuggestions[0]);
    // Dropdown should be closed
    expect(screen.queryByText('Plywood Sheet')).not.toBeInTheDocument();
  });

  it('safely closes dropdown and does not remain stuck open even if onSelect throws', () => {
    useQuery.mockReturnValue({ data: mockSuggestions, isLoading: false });
    const failingOnSelect = vi.fn(() => {
      throw new Error('qty is not defined');
    });

    render(
      <Autocomplete
        value="Teak"
        placeholder="Select Product"
        endpoint="/products"
        onSelect={failingOnSelect}
      />
    );

    const input = screen.getByPlaceholderText('Select Product');
    fireEvent.focus(input);

    const item = screen.getByText('Teak Door');
    // Clicking or pointer down should not crash the component and should close dropdown
    expect(() => fireEvent.pointerDown(item)).not.toThrow();
    expect(failingOnSelect).toHaveBeenCalled();
    expect(screen.queryByText('Plywood Sheet')).not.toBeInTheDocument();
  });

  it('selects the first suggestion on pressing Enter', () => {
    useQuery.mockReturnValue({ data: mockSuggestions, isLoading: false });
    const onSelectMock = vi.fn();

    render(
      <Autocomplete
        value="Teak"
        placeholder="Select Product"
        endpoint="/products"
        onSelect={onSelectMock}
      />
    );

    const input = screen.getByPlaceholderText('Select Product');
    fireEvent.focus(input);

    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(onSelectMock).toHaveBeenCalledWith(mockSuggestions[0]);
  });
});


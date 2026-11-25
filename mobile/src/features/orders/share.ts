import { Linking, Share } from 'react-native';
import { formatINR, formatShortDate } from '@/lib/format';
import type { Order } from './types';

/** Same text as the web's "Share on WhatsApp" (OrderDetails.jsx formatEstimateText). */
export function buildEstimateText(order: Order): string {
  const items = order.items ?? [];
  const discount = Number(order.discount || 0);
  const paid = Number(order.paidAmount || 0);
  const subtotal = items.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0);
  const netTotal = subtotal - discount;
  const balance = netTotal - paid;
  const d = new Date(order.orderDate);
  const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

  let text = `*ESTIMATE* #${order.orderNo || order.id}\n`;
  text += `Date: ${date}\n`;
  text += `Customer: ${order.customer?.name || 'Walk-in'}\n\n`;
  text += `*Items:*\n`;
  items.forEach((item, i) => {
    text += `${i + 1}. ${item.productName} x ${Number(item.quantity)} = ${formatINR(item.lineTotal)}\n`;
  });
  text += `\n-------------------\n`;
  text += `Subtotal: ${formatINR(subtotal)}\n`;
  if (discount > 0) text += `Discount: -${formatINR(discount)}\n`;
  text += `*Total: ${formatINR(netTotal)}*\n`;
  if (paid > 0) text += `Paid: -${formatINR(paid)}\n`;
  if (balance > 0) text += `*Balance Due: ${formatINR(balance)}*\n`;
  return text;
}

/** 10-digit Indian numbers get the 91 prefix, like the web. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 ? digits : null;
}

/**
 * Opens WhatsApp straight to the customer's chat with the estimate text; without a phone
 * number, falls back to the system share sheet (WhatsApp, SMS, ...) instead of an error.
 */
export async function shareEstimate(order: Order) {
  const text = buildEstimateText(order);
  const number = whatsappNumber(order.customer?.phone);
  if (number) {
    const url = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // fall through to the share sheet
    }
  }
  await Share.share({ message: text });
}

export const formatOrderDate = formatShortDate;

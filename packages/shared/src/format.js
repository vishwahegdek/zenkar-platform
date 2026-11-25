/**
 * Rupees with Indian digit grouping (₹1,23,456), rounded to whole rupees.
 * Same output as the Wood Estimator's former formatCurrency.
 * @param {number|string|null|undefined} amount
 * @returns {string}
 */
export const formatINR = (amount) => {
  const num = Math.round(parseFloat(String(amount)) || 0);
  return '₹' + num.toLocaleString('en-IN');
};

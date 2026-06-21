export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(amount);
}

export function CurrencyCell({ amount }: { amount: number }) {
  return <td className="currency">{formatCurrency(amount)}</td>;
}

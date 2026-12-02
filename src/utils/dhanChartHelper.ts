import { getDhanSecurityId, isIndexSymbol } from '../data/dhanSecurityMap';

export function openDhanChart(stock: { symbol: string; securityId?: string }) {
  const symbol = (stock.symbol || 'NIFTY').toUpperCase().trim();
  // Open tv.dhan.co chart platform directly
  const chartUrl = `https://tv.dhan.co`;
  console.log(`Opening Dhan Web Chart for ${symbol} -> ${chartUrl}`);
  window.open(chartUrl, '_blank');
}

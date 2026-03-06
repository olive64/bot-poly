require("dotenv").config();

module.exports = {
  binance: {
    apiKey: process.env.BINANCE_API_KEY,
    secret: process.env.BINANCE_SECRET_KEY,
    testnet: process.env.NODE_ENV === "test",
  },
  polymarket: {
    privateKey: process.env.POLYMARKET_PRIVATE_KEY,
    address: process.env.POLYMARKET_ADDRESS,
    marketId: process.env.BTC_USD_MARKET_ID,
    rpcUrl: process.env.POLYGON_RPC_URL || "https://polygon-rpc.com",
  },
  trading: {
    maxPositionSize: parseFloat(process.env.MAX_POSITION_SIZE),
    stopLossPercent: parseFloat(process.env.STOP_LOSS_PERCENT),
    takeProfitPercent: parseFloat(process.env.TAKE_PROFIT_PERCENT),
    maxDailyTrades: parseInt(process.env.MAX_DAILY_TRADES),
    riskPerTrade: parseFloat(process.env.RISK_PER_TRADE),
    slippage: {
      market: 0.001, // 0.1% slippage marché standard
      limit: 0.0005, // 0.05% pour ordres limite
      emergency: 0.005, // 0.5% pour fermetures urgentes
      volatilityMultiplier: 2, // Multiplicateur en haute volatilité
    },
  },
  strategy: {
    momentumPeriod: 5, // minutes
    rsiPeriod: 14,
    rsiOverbought: 70,
    rsiOversold: 30,
    macdFast: 12,
    macdSlow: 26,
    macdSignal: 9,
  },

  risk: {
    maxSlippage: 0.02, // 2% slippage maximum accepté
    slippageProtection: true,
    minLiquidity: 100000, // Liquidité minimale en USDT
  },
};

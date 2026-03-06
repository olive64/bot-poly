class PolymarketSlippageCalculator {
  constructor(config) {
    this.config = config;
  }

  /**
   * Calcule le slippage réel à partir de l'order book
   */
  calculateOrderBookSlippage(orderBook, amount, side) {
    if (!orderBook || !orderBook.asks || !orderBook.bids) {
      return this.config.market * 100;
    }

    const orders = side === "BUY" ? orderBook.asks : orderBook.bids;
    let remainingValue = amount;
    let weightedPrice = 0;
    let filledValue = 0;

    for (const level of orders) {
      const levelValue = level.price * level.size;
      const available = Math.min(remainingValue, levelValue);

      weightedPrice += level.price * (available / level.price); // Nombre de shares
      filledValue += available;
      remainingValue -= available;

      if (remainingValue <= 0) break;
    }

    if (filledValue === 0) return Infinity;

    const averagePrice =
      weightedPrice / (filledValue / (orders[0]?.price || 1));
    const marketPrice = side === "BUY" ? orders[0]?.price : orders[0]?.price;

    const slippage = Math.abs((averagePrice - marketPrice) / marketPrice) * 100;

    return {
      slippagePercent: slippage,
      averagePrice,
      filledValue,
      remainingValue,
      canFill: remainingValue <= 0,
    };
  }

  /**
   * Calcule le coût total incluant le slippage
   */
  calculateTotalCost(orderBook, amount, side) {
    const result = this.calculateOrderBookSlippage(orderBook, amount, side);

    if (!result.canFill) {
      return {
        canFill: false,
        estimatedCost: amount,
        reason: "INSUFFICIENT_LIQUIDITY",
      };
    }

    const executionPrice = result.averagePrice;
    const shares = amount / executionPrice;
    const costWithoutSlippage = amount;
    const costWithSlippage = shares * executionPrice;

    return {
      canFill: true,
      shares,
      executionPrice: result.averagePrice,
      estimatedCost: costWithSlippage,
      costWithoutSlippage,
      slippageCost: costWithSlippage - costWithoutSlippage,
      slippagePercent: result.slippagePercent,
      marketPrice:
        side === "BUY" ? orderBook.asks[0]?.price : orderBook.bids[0]?.price,
    };
  }

  /**
   * Trouve la taille optimale pour minimiser le slippage
   */
  findOptimalSize(orderBook, maxSlippage = 1.0) {
    const testSizes = [100, 500, 1000, 5000, 10000, 25000, 50000, 100000];
    const results = [];

    for (const size of testSizes) {
      const buyImpact = this.calculateOrderBookSlippage(orderBook, size, "BUY");
      const sellImpact = this.calculateOrderBookSlippage(
        orderBook,
        size,
        "SELL",
      );

      results.push({
        size,
        buySlippage: buyImpact.slippagePercent || Infinity,
        sellSlippage: sellImpact.slippagePercent || Infinity,
        buyCanFill: buyImpact.canFill,
        sellCanFill: sellImpact.canFill,
      });
    }

    const optimal = results.find(
      (r) =>
        r.buySlippage <= maxSlippage &&
        r.sellSlippage <= maxSlippage &&
        r.buyCanFill &&
        r.sellCanFill,
    );

    return optimal || results[0];
  }

  /**
   * Calcule le score de liquidité du marché
   */
  calculateLiquidityScore(orderBook) {
    if (!orderBook) return 0;

    const spread = orderBook.spread;
    const totalLiquidity = orderBook.liquidity.total;
    const bidAskImbalance = Math.abs(
      (orderBook.liquidity.bids - orderBook.liquidity.asks) /
        (orderBook.liquidity.bids + orderBook.liquidity.asks),
    );

    // Score basé sur plusieurs facteurs
    let score = 100;

    // Pénalité pour spread élevé
    if (spread > 2) score -= 30;
    else if (spread > 1) score -= 15;
    else if (spread > 0.5) score -= 5;

    // Pénalité pour faible liquidité
    if (totalLiquidity < 10000) score -= 40;
    else if (totalLiquidity < 50000) score -= 20;
    else if (totalLiquidity < 100000) score -= 10;

    // Pénalité pour déséquilibre
    if (bidAskImbalance > 0.5) score -= 20;
    else if (bidAskImbalance > 0.3) score -= 10;

    return Math.max(0, Math.min(100, score));
  }
}

module.exports = PolymarketSlippageCalculator;

class PolymarketBookAnalyzer {
  constructor(client) {
    this.client = client;
    this.snapshots = [];
  }

  /**
   * Capture un snapshot de l'order book
   */
  async takeSnapshot() {
    const book = await this.client.getOrderBook();
    const bbo = await this.client.getBBO();

    const snapshot = {
      timestamp: Date.now(),
      book,
      bbo,
      metrics: this.calculateMetrics(book),
    };

    this.snapshots.push(snapshot);

    // Garder seulement les 100 derniers snapshots
    if (this.snapshots.length > 100) {
      this.snapshots.shift();
    }

    return snapshot;
  }

  /**
   * Calcule les métriques avancées
   */
  calculateMetrics(book) {
    // Prix pondérés par le volume
    const weightedBidPrice =
      book.bids.reduce((sum, b) => sum + b.price * b.size, 0) /
      book.bids.reduce((sum, b) => sum + b.size, 0);
    const weightedAskPrice =
      book.asks.reduce((sum, a) => sum + a.price * a.size, 0) /
      book.asks.reduce((sum, a) => sum + a.size, 0);

    // Élasticité du marché
    const bidElasticity = this.calculateElasticity(book.bids);
    const askElasticity = this.calculateElasticity(book.asks);

    // Concentration
    const bidConcentration =
      book.bids.slice(0, 5).reduce((sum, b) => sum + b.value, 0) /
      book.liquidity.bids;
    const askConcentration =
      book.asks.slice(0, 5).reduce((sum, a) => sum + a.value, 0) /
      book.liquidity.asks;

    return {
      weightedBidPrice,
      weightedAskPrice,
      weightedMidPrice: (weightedBidPrice + weightedAskPrice) / 2,
      bidElasticity,
      askElasticity,
      bidConcentration,
      askConcentration,
      marketPressure:
        (book.liquidity.bids - book.liquidity.asks) / book.liquidity.total,
      microPrice: this.calculateMicroPrice(book),
    };
  }

  /**
   * Calcule l'élasticité du carnet
   */
  calculateElasticity(orders) {
    if (orders.length < 2) return 0;

    // Plus l'élasticité est élevée, plus le marché est sensible
    let totalElasticity = 0;
    for (let i = 1; i < orders.length; i++) {
      const priceChange =
        (orders[i].price - orders[i - 1].price) / orders[i - 1].price;
      const volumeChange =
        (orders[i].size - orders[i - 1].size) / orders[i - 1].size;
      totalElasticity += Math.abs(volumeChange / priceChange);
    }

    return totalElasticity / (orders.length - 1);
  }

  /**
   * Calcule le micro-price (price discovery)
   */
  calculateMicroPrice(book) {
    const bestBid = book.bids[0]?.price || 0;
    const bestAsk = book.asks[0]?.price || 1;
    const bidSize = book.bids[0]?.size || 0;
    const askSize = book.asks[0]?.size || 0;

    return (bestBid * askSize + bestAsk * bidSize) / (bidSize + askSize);
  }

  /**
   * Détecte les patterns d'order book
   */
  detectPatterns() {
    if (this.snapshots.length < 10) return [];

    const patterns = [];
    const recent = this.snapshots.slice(-10);

    // Pattern de support/résistance
    const bidSupport = recent.every(
      (s) => s.book.bids[0]?.price > recent[0].book.bids[0]?.price * 0.99,
    );
    const askResistance = recent.every(
      (s) => s.book.asks[0]?.price < recent[0].book.asks[0]?.price * 1.01,
    );

    if (bidSupport) patterns.push("SUPPORT_DETECTED");
    if (askResistance) patterns.push("RESISTANCE_DETECTED");

    // Pattern d'absorption
    const bidVolumes = recent.map((s) => s.book.liquidity.bids);
    const askVolumes = recent.map((s) => s.book.liquidity.asks);

    const bidIncreasing = bidVolumes.every(
      (v, i, arr) => i === 0 || v > arr[i - 1],
    );
    const askDecreasing = askVolumes.every(
      (v, i, arr) => i === 0 || v < arr[i - 1],
    );

    if (bidIncreasing && askDecreasing) patterns.push("ABSORPTION_BUY");

    return patterns;
  }

  /**
   * Génère un rapport de santé du marché
   */
  generateHealthReport() {
    const latest = this.snapshots[this.snapshots.length - 1];
    if (!latest) return null;

    const patterns = this.detectPatterns();
    const metrics = latest.metrics;

    let grade = "A";
    const issues = [];

    if (metrics.bidConcentration > 0.7) {
      grade = "C";
      issues.push("Haute concentration des bids");
    }
    if (metrics.askConcentration > 0.7) {
      grade = "C";
      issues.push("Haute concentration des asks");
    }
    if (Math.abs(metrics.marketPressure) > 0.3) {
      grade = grade === "A" ? "B" : grade;
      issues.push("Pression marché significative");
    }
    if (latest.book.spread > 1) {
      grade = "D";
      issues.push("Spread trop élevé");
    }

    return {
      grade,
      timestamp: latest.timestamp,
      microPrice: metrics.microPrice,
      spread: latest.book.spread,
      pressure: metrics.marketPressure * 100,
      patterns,
      issues,
      recommendation:
        grade === "A"
          ? "FAVORABLE"
          : grade === "B"
            ? "CAUTION"
            : grade === "C"
              ? "RISKY"
              : "AVOID",
    };
  }
}

module.exports = PolymarketBookAnalyzer;

class SlippageAnalyzer {
  constructor(binanceClient) {
    this.binance = binanceClient;
  }

  async analyzeHistoricalSlippage(days = 30) {
    console.log(`Analyse du slippage historique sur ${days} jours...`.cyan);

    const results = {
      byHour: {},
      byVolatility: {},
      byVolume: {},
      averageSlippage: 0,
      maxSlippage: 0,
      recommendations: [],
    };

    // Récupérer les données historiques
    const candles = await this.binance.getCandles("BTC/USDT", "5m", 1000);

    for (let i = 1; i < candles.length; i++) {
      const volume = candles[i].volume;
      const priceChange =
        Math.abs(candles[i].close - candles[i - 1].close) /
        candles[i - 1].close;
      const hour = new Date(candles[i].timestamp).getHours();

      // Simuler le slippage pour différentes tailles de trade
      const tradeSizes = [1000, 5000, 10000, 50000];

      tradeSizes.forEach((size) => {
        const simulatedSlippage = this.calculateHistoricalSlippage(
          volume,
          priceChange,
          size,
        );

        // Grouper par heure
        if (!results.byHour[hour]) results.byHour[hour] = [];
        results.byHour[hour].push(simulatedSlippage);

        // Grouper par niveau de volatilité
        const volBucket = Math.floor(priceChange * 1000) / 10; // buckets de 0.1%
        if (!results.byVolatility[volBucket])
          results.byVolatility[volBucket] = [];
        results.byVolatility[volBucket].push(simulatedSlippage);

        // Grouper par volume
        const volumeBucket = Math.floor(volume / 100) * 100;
        if (!results.byVolume[volumeBucket])
          results.byVolume[volumeBucket] = [];
        results.byVolume[volumeBucket].push(simulatedSlippage);
      });
    }

    // Calculer les moyennes
    for (let hour in results.byHour) {
      results.byHour[hour] = this.average(results.byHour[hour]);
    }

    for (let vol in results.byVolatility) {
      results.byVolatility[vol] = this.average(results.byVolatility[vol]);
    }

    for (let vol in results.byVolume) {
      results.byVolume[vol] = this.average(results.byVolume[vol]);
    }

    // Trouver les meilleurs moments pour trader
    const bestHours = Object.entries(results.byHour)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 3)
      .map(([hour, slippage]) => `${hour}h (${(slippage * 100).toFixed(2)}%)`);

    results.recommendations = [
      `Meilleurs moments pour trader: ${bestHours.join(", ")}`,
      `Éviter de trader quand la volatilité > 2% (slippage moyen: ${(results.byVolatility[2] * 100 || 0).toFixed(2)}%)`,
      `Taille max recommandée: ${this.findOptimalTradeSize(results.byVolume)} USDT`,
    ];

    return results;
  }

  calculateHistoricalSlippage(volume, volatility, tradeSize) {
    // Formule simplifiée: slippage = (tradeSize/volume) * 0.1 + volatility * 0.5
    return (tradeSize / volume) * 0.1 + volatility * 0.5;
  }

  average(arr) {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  findOptimalTradeSize(volumeData) {
    const maxAcceptableSlippage = 0.005; // 0.5%

    const sizes = Object.entries(volumeData)
      .filter(([_, slippage]) => slippage <= maxAcceptableSlippage)
      .map(([size, _]) => parseInt(size));

    return sizes.length > 0 ? Math.max(...sizes) : 1000;
  }
}

module.exports = SlippageAnalyzer;

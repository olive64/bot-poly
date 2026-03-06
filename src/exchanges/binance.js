const ccxt = require("ccxt");
const config = require("../config");

class BinanceClient {
  constructor(testnet = false) {
    this.exchange = new ccxt.binance({
      apiKey: config.binance.apiKey,
      secret: config.binance.secret,
      enableRateLimit: true,
      options: {
        defaultType: "spot",
      },
    });

    if (testnet) {
      this.exchange.setSandboxMode(true);
    }
  }

  async getCandles(symbol = "BTC/USDT", timeframe = "5m", limit = 100) {
    try {
      const candles = await this.exchange.fetchOHLCV(
        symbol,
        timeframe,
        undefined,
        limit,
      );

      // CORRECTION: remplacer 'cables' par 'candles'
      if (!candles || !Array.isArray(candles)) {
        console.error("Format de données invalide:", candles);
        return [];
      }

      return candles.map((candle) => ({
        timestamp: candle[0],
        open: candle[1],
        high: candle[2],
        low: candle[3],
        close: candle[4],
        volume: candle[5],
      }));
    } catch (error) {
      console.error("Erreur Binance:", error.message);
      return []; // Retourner un tableau vide plutôt que undefined
    }
  }

  async getCurrentPrice(symbol = "BTC/USDT") {
    try {
      const ticker = await this.exchange.fetchTicker(symbol);
      return ticker.last;
    } catch (error) {
      console.error("Erreur prix Binance:", error.message);
      throw error;
    }
  }

  async getBalance(currency = "USDT") {
    try {
      const balance = await this.exchange.fetchBalance();
      return balance[currency];
    } catch (error) {
      console.error("Erreur balance:", error.message);
      throw error;
    }
  }

  async getOrderBook(symbol = "BTC/USDT", limit = 20) {
    try {
      const orderBook = await this.exchange.fetchOrderBook(symbol, limit);
      return {
        bids: orderBook.bids.slice(0, limit),
        asks: orderBook.asks.slice(0, limit),
        timestamp: orderBook.timestamp,
      };
    } catch (error) {
      console.error("Erreur order book:", error.message);
      return null;
    }
  }

  async getAverageVolume(symbol = "BTC/USDT", period = 20) {
    try {
      const candles = await this.getCandles(symbol, "5m", period);
      const volumes = candles.map((c) => c.volume);
      return volumes.reduce((a, b) => a + b, 0) / volumes.length;
    } catch (error) {
      console.error("Erreur volume moyen:", error.message);
      return 100; // Valeur par défaut
    }
  }

  async calculateVolatility(symbol = "BTC/USDT", period = 20) {
    try {
      const candles = await this.getCandles(symbol, "5m", period);
      const returns = [];

      for (let i = 1; i < candles.length; i++) {
        const dailyReturn =
          (candles[i].close - candles[i - 1].close) / candles[i - 1].close;
        returns.push(dailyReturn);
      }

      // Écart-type des rendements
      const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
      const variance =
        returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / returns.length;

      return Math.sqrt(variance);
    } catch (error) {
      console.error("Erreur calcul volatilité:", error.message);
      return 0.01; // 1% de volatilité par défaut
    }
  }

  async getCandlesBatch(
    symbol = "BTC/USDT",
    timeframe = "5m",
    totalCandles = 8640,
  ) {
    try {
      const allCandles = [];
      const limit = 1000; // Max par requête
      const needs = Math.ceil(totalCandles / limit);

      console.log(
        `📦 Récupération de ${totalCandles} bougies en ${needs} lots...`,
      );

      for (let i = 0; i < needs; i++) {
        // Calculer le décalage temporel
        const since =
          i === 0
            ? undefined
            : allCandles[0]?.timestamp - limit * 5 * 60 * 1000;

        const candles = await this.exchange.fetchOHLCV(
          symbol,
          timeframe,
          since,
          Math.min(limit, totalCandles - i * limit),
        );

        const formatted = candles.map((c) => ({
          timestamp: c[0],
          open: c[1],
          high: c[2],
          low: c[3],
          close: c[4],
          volume: c[5],
        }));

        // Ajouter au début du tableau (pour garder l'ordre chronologique)
        allCandles.unshift(...formatted);

        console.log(`   Lot ${i + 1}/${needs}: ${formatted.length} bougies`);

        // Pause pour éviter de surcharger l'API
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      console.log(`✅ Total: ${allCandles.length} bougies récupérées`);
      return allCandles;
    } catch (error) {
      console.error("Erreur récupération lots:", error.message);
      return [];
    }
  }
}

module.exports = BinanceClient;

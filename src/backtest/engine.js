const Table = require("cli-table3");
const config = require("../config");
require("colors");

class BacktestEngine {
  constructor(strategy, binanceClient) {
    this.strategy = strategy;
    this.binance = binanceClient;
    this.results = {
      trades: [],
      initialCapital: 500,
      finalCapital: 500,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      totalPnL: 0,
      winRate: 0,
      sharpeRatio: 0,
    };
    this.slippageHistory = [];
    this.confidenceIntervals = {};
  }

  async run(initialCapital = 1000, days = 30) {
    console.log("🚀 Démarrage du backtest...".cyan);
    console.log(`📅 Période: ${days} jours\n`);

    this.results.initialCapital = initialCapital;
    this.results.finalCapital = initialCapital;

    // Calculer le nombre de bougies nécessaires
    const candlesNeeded = days * 24 * 12; // 12 bougies de 5min par heure
    console.log(`📊 Bougies nécessaires: ${candlesNeeded}\n`);

    // Récupérer les données historiques
    const candles = await this.binance.getCandlesBatch(
      "BTC/USDT",
      "5m",
      candlesNeeded,
    );

    if (!candles || candles.length === 0) {
      console.log("❌ Aucune donnée récupérée");
      return this.results;
    }

    // Afficher la période
    const startDate = new Date(candles[0].timestamp);
    const endDate = new Date(candles[candles.length - 1].timestamp);
    console.log(`\n📅 Période du backtest:`);
    console.log(`   Du: ${startDate.toLocaleString()}`);
    console.log(`   Au: ${endDate.toLocaleString()}`);
    console.log(
      `   Durée: ${((endDate - startDate) / (1000 * 60 * 60 * 24)).toFixed(2)} jours\n`,
    );

    // Stocker toutes les bougies
    this.allCandles = candles;

    // Simuler les trades
    console.log(`🔄 Exécution des trades...`);
    let tradesExecuted = 0;

    for (let i = 100; i < candles.length - 1; i++) {
      // Commencer avec assez de données
      const data = {
        candles: candles.slice(0, i + 1),
      };

      const signal = this.strategy.analyze(data);

      if (this.strategy.shouldTrade(signal) && signal.signal !== "wait") {
        await this.executeTrade(signal, candles[i], i, candles);
        tradesExecuted++;

        // Afficher progression tous les 50 trades
        if (tradesExecuted % 50 === 0) {
          console.log(`   ${tradesExecuted} trades exécutés...`);
        }
      }
    }

    console.log(`\n✅ ${tradesExecuted} trades exécutés au total`);

    this.calculateMetrics();
    this.displayResults();

    return this.results;
  }

  async run(initialCapital = 500, days = 30) {
    console.log("🚀 Démarrage du backtest...".cyan);

    this.results.initialCapital = initialCapital;
    this.results.finalCapital = initialCapital;

    const candles = await this.binance.getCandlesBatch(
      "BTC/USDT",
      "5m",
      days * 24 * 12,
    );

    if (!candles || candles.length === 0) return this.results;

    console.log(
      `📅 Période: ${new Date(candles[0].timestamp).toLocaleDateString()} → ${new Date(candles[candles.length - 1].timestamp).toLocaleDateString()}`,
    );

    let tradesExecuted = 0;

    // Pour chaque fenêtre de 5 minutes
    for (let i = 100; i < candles.length - 1; i++) {
      const currentCandle = candles[i];
      const nextCandle = candles[i + 1];

      // Analyser au début de la fenêtre
      const data = { candles: candles.slice(0, i + 1) };
      const signal = this.strategy.analyze(data);

      if (signal.signal !== "wait") {
        // Exécuter le trade pour cette fenêtre
        const trade = await this.executeTradeForWindow(
          signal,
          currentCandle,
          nextCandle,
        );

        if (trade) {
          tradesExecuted++;
          this.results.trades.push(trade);
          this.results.finalCapital += trade.pnl;

          if (trade.pnl > 0) this.results.winningTrades++;
          else this.results.losingTrades++;
        }
      }
    }

    this.calculateMetrics();
    this.displayResults();

    return this.results;
  }

  // Nouvelle méthode pour trader sur une fenêtre spécifique
  async executeTradeForWindow(signal, startCandle, endCandle) {
    const entryPrice = startCandle.close;
    const exitPrice = endCandle.close;
    const direction = signal.signal;
    const size = this.results.finalCapital * 0.02;

    const pnl =
      direction === "BUY"
        ? (exitPrice - entryPrice) * (size / entryPrice)
        : (entryPrice - exitPrice) * (size / entryPrice);

    return {
      entryPrice,
      exitPrice,
      size,
      direction,
      entryTime: startCandle.timestamp,
      exitTime: endCandle.timestamp,
      pnl,
      pnlPercent: (pnl / size) * 100,
      windowStart: new Date(startCandle.timestamp).toLocaleTimeString(),
      windowEnd: new Date(endCandle.timestamp).toLocaleTimeString(),
    };
  }

  calculateMetrics() {
    this.results.totalTrades = this.results.trades.length;
    this.results.totalPnL =
      this.results.finalCapital - this.results.initialCapital;
    this.results.winRate =
      this.results.totalTrades > 0
        ? (this.results.winningTrades / this.results.totalTrades) * 100
        : 0;

    // Calcul du Sharpe Ratio simplifié
    const returns = this.results.trades.map((t) => t.pnlPercent / 100);
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const stdDev = Math.sqrt(
      returns
        .map((r) => Math.pow(r - avgReturn, 2))
        .reduce((a, b) => a + b, 0) / returns.length,
    );
    this.results.sharpeRatio =
      stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0;
  }

  displayResults() {
    const table = new Table({
      head: ["Métrique", "Valeur".cyan],
      colWidths: [20, 30],
    });

    table.push(
      ["Capital Initial", `${this.results.initialCapital} USDT`.green],
      ["Capital Final", `${this.results.finalCapital.toFixed(2)} USDT`.green],
      [
        "P&L Total",
        `${this.results.totalPnL > 0 ? "+" : ""}${this.results.totalPnL.toFixed(2)} USDT`
          .green,
      ],
      ["Trades Total", `${this.results.totalTrades}`.yellow],
      ["Trades Gagnants", `${this.results.winningTrades}`.green],
      ["Trades Perdants", `${this.results.losingTrades}`.red],
      ["Win Rate", `${this.results.winRate.toFixed(2)}%`.cyan],
      ["Sharpe Ratio", `${this.results.sharpeRatio.toFixed(2)}`.magenta],
    );

    console.log("\n📊 Résultats du Backtest".cyan.bold);
    console.log(table.toString());

    // Afficher les 10 derniers trades avec les BONNES propriétés
    if (this.results.trades.length > 0) {
      console.log("\n📈 Derniers trades:".cyan);
      const tradesTable = new Table({
        head: ["#", "Direction", "Entrée", "Sortie", "size", "P&L", "P&L %"],
        colWidths: [5, 10, 15, 15, 15, 10],
      });

      this.results.trades.slice(-10).forEach((trade, i) => {
        tradesTable.push([
          i + 1,
          trade.direction === "BUY" ? "BUY".green : "SELL".red,
          trade.entryPrice ? trade.entryPrice.toFixed(2) : "N/A",
          trade.exitPrice ? trade.exitPrice.toFixed(2) : "N/A",
          trade.size ? trade.size.toFixed(2) : "N/A",
          `${trade.pnl > 0 ? "+" : ""}${trade.pnl ? trade.pnl.toFixed(2) : "0"}`,
          `${trade.pnlPercent ? (trade.pnlPercent > 0 ? "+" : "") : ""}${trade.pnlPercent ? trade.pnlPercent.toFixed(2) : "0"}%`,
        ]);
      });

      console.log(tradesTable.toString());
    }

    // Stats de slippage (optionnel)
    if (this.slippageHistory && this.slippageHistory.length > 0) {
      const slippageStats = this.calculateSlippageStats();
      if (slippageStats) {
        console.log("\n📊 Statistiques Slippage:".yellow);
        console.log(
          `Slippage moyen: ${(slippageStats.average * 100).toFixed(2)}%`,
        );
        console.log(`Slippage max: ${(slippageStats.max * 100).toFixed(2)}%`);
      }
    }
  }

  async executeTradeWithSlippage(signal, candle, marketConditions) {
    // Simuler un slippage réaliste
    const baseSlippage = 0.001; // 0.1% de base
    const volatilitySlippage = marketConditions.volatility * 0.5;
    const sizeSlippage =
      (signal.positionSize / marketConditions.averageVolume) * 0.1;

    const totalSlippage = Math.min(
      baseSlippage + volatilitySlippage + sizeSlippage,
      0.02, // Max 2% de slippage
    );

    // Appliquer le slippage au prix d'entrée et de sortie
    let entryPrice = signal.price;
    let exitPrice = candle.close;

    if (signal.signal === "BUY") {
      // Pour un achat, on paie un peu plus cher à l'entrée
      entryPrice = signal.price * (1 + totalSlippage);
      // À la vente, on reçoit un peu moins cher
      exitPrice = candle.close * (1 - totalSlippage * 0.7);
    } else {
      // Pour une vente, on reçoit moins cher à l'entrée
      entryPrice = signal.price * (1 - totalSlippage);
      // Pour couvrir, on paie plus cher
      exitPrice = candle.close * (1 + totalSlippage * 0.7);
    }

    const trade = {
      entryPrice: entryPrice,
      exitPrice: exitPrice,
      theoreticalEntry: signal.price,
      theoreticalExit: candle.close,
      slippage: totalSlippage,
      // ... reste du trade
    };

    // Calculer P&L avec slippage
    if (trade.direction === "BUY") {
      trade.pnl = (exitPrice - entryPrice) * (trade.size / entryPrice);
    } else {
      trade.pnl = (entryPrice - exitPrice) * (trade.size / entryPrice);
    }

    // Ajouter le slippage à l'historique
    this.slippageHistory.push({
      timestamp: candle.timestamp,
      slippage: totalSlippage,
      volatility: marketConditions.volatility,
      volume: candle.volume,
    });

    return trade;
  }

  calculateSlippageStats() {
    if (this.slippageHistory.length === 0) return null;

    const slippages = this.slippageHistory.map((s) => s.slippage);
    const avgSlippage = slippages.reduce((a, b) => a + b, 0) / slippages.length;
    const maxSlippage = Math.max(...slippages);
    const minSlippage = Math.min(...slippages);

    return {
      average: avgSlippage,
      max: maxSlippage,
      min: minSlippage,
      totalTradesWithSlippage: this.slippageHistory.length,
    };
  }
}

module.exports = BacktestEngine;

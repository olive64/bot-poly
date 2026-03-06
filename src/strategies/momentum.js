const ExpectedValueCalculator = require("../indicators/expectedValue");

class MomentumStrategy {
  constructor() {
    this.lastSignal = null;
    this.signals = [];
    this.bookHistory = [];
    this.evCalculator = new ExpectedValueCalculator();
  }

  /**
   * Analyse l'order book pour confirmer le signal
   */
  analyzeOrderBook(orderBook, signal) {
    if (!orderBook) return { confirm: false, reason: "No book data" };

    const analysis = {
      confirm: false,
      confidence: 0,
      reasons: [],
    };

    // Analyser le déséquilibre du carnet d'ordres
    const bidVolume = orderBook.liquidity.bids;
    const askVolume = orderBook.liquidity.asks;
    const imbalance = ((bidVolume - askVolume) / (bidVolume + askVolume)) * 100;

    // Pour un signal BUY, on veut plus de bids que d'asks
    if (signal.signal === "BUY") {
      if (imbalance > 20) {
        analysis.confidence += 30;
        analysis.reasons.push(
          `Fort déséquilibre acheteur: ${imbalance.toFixed(1)}%`,
        );
        analysis.confirm = true;
      } else if (imbalance > 10) {
        analysis.confidence += 15;
        analysis.reasons.push(
          `Déséquilibre acheteur modéré: ${imbalance.toFixed(1)}%`,
        );
        analysis.confirm = true;
      }
    }

    // Pour un signal SELL, on veut plus d'asks que de bids
    if (signal.signal === "SELL") {
      if (imbalance < -20) {
        analysis.confidence += 30;
        analysis.reasons.push(
          `Fort déséquilibre vendeur: ${(-imbalance).toFixed(1)}%`,
        );
        analysis.confirm = true;
      } else if (imbalance < -10) {
        analysis.confidence += 15;
        analysis.reasons.push(
          `Déséquilibre vendeur modéré: ${(-imbalance).toFixed(1)}%`,
        );
        analysis.confirm = true;
      }
    }

    // Analyser le spread
    if (orderBook.spread < 0.5) {
      analysis.confidence += 20;
      analysis.reasons.push(`Spread serré: ${orderBook.spread.toFixed(2)}%`);
    } else if (orderBook.spread > 2) {
      analysis.confidence -= 20;
      analysis.reasons.push(
        `Spread large: ${orderBook.spread.toFixed(2)}% - risque élevé`,
      );
      analysis.confirm = false;
    }

    // Analyser la profondeur aux meilleurs prix
    const topBids = orderBook.bids.slice(0, 3);
    const topAsks = orderBook.asks.slice(0, 3);

    const bidWall = topBids.reduce((sum, b) => sum + b.value, 0);
    const askWall = topAsks.reduce((sum, a) => sum + a.value, 0);

    if (signal.signal === "BUY" && bidWall > askWall * 1.5) {
      analysis.confidence += 25;
      analysis.reasons.push("Mur d'achats aux meilleurs prix");
    } else if (signal.signal === "SELL" && askWall > bidWall * 1.5) {
      analysis.confidence += 25;
      analysis.reasons.push("Mur de ventes aux meilleurs prix");
    }

    return analysis;
  }

  /**
   * Version améliorée de l'analyse avec order book
   */
  async analyzeWithBook(data, polymarketClient) {
    const baseSignal = this.analyze(data);

    if (baseSignal.signal === "wait") {
      return baseSignal;
    }

    // Récupérer l'order book Polymarket
    const orderBook = await polymarketClient.getOrderBook();

    // Analyser le book
    const bookAnalysis = this.analyzeOrderBook(orderBook, baseSignal);

    // Ajuster le signal
    const finalSignal = {
      ...baseSignal,
      confidence: Math.min(
        100,
        baseSignal.confidence + bookAnalysis.confidence,
      ),
      bookConfirmed: bookAnalysis.confirm,
      bookReasons: bookAnalysis.reasons,
      bookData: {
        spread: orderBook.spread,
        imbalance:
          ((orderBook.liquidity.bids - orderBook.liquidity.asks) /
            (orderBook.liquidity.bids + orderBook.liquidity.asks)) *
          100,
        bidLiquidity: orderBook.liquidity.bids,
        askLiquidity: orderBook.liquidity.asks,
        midPrice: orderBook.midPrice,
      },
    };

    // Ajouter à l'historique
    this.bookHistory.push({
      timestamp: Date.now(),
      signal: finalSignal.signal,
      bookData: finalSignal.bookData,
    });

    return finalSignal;
  }

  /**
   * Détecte les manipulations de marché via l'order book
   */
  detectMarketManipulation(orderBook) {
    const alerts = [];

    // Détecter les murs artificiels
    const bidLevels = orderBook.bids.map((b) => b.value);
    const askLevels = orderBook.asks.map((a) => a.value);

    const avgBid = bidLevels.reduce((a, b) => a + b, 0) / bidLevels.length;
    const avgAsk = askLevels.reduce((a, b) => a + b, 0) / askLevels.length;

    const maxBid = Math.max(...bidLevels);
    const maxAsk = Math.max(...askLevels);

    if (maxBid > avgBid * 5) {
      alerts.push("⚠️ Mur d'achat suspect détecté");
    }
    if (maxAsk > avgAsk * 5) {
      alerts.push("⚠️ Mur de vente suspect détecté");
    }

    // Détecter les retraits rapides
    if (this.bookHistory.length > 5) {
      const recentBids = this.bookHistory
        .slice(-5)
        .map((h) => h.bookData.bidLiquidity);
      const bidVolatility = Math.max(...recentBids) - Math.min(...recentBids);

      if (bidVolatility > avgBid * 2) {
        alerts.push("⚠️ Volatilité anormale de la liquidité");
      }
    }

    return alerts;
  }

  // Méthode analyze() - C'EST CELLE-CI QUI MANQUAIT !
  analyze(data) {
    const { candles } = data;

    if (!candles || candles.length < 20) {
      return {
        signal: "wait",
        confidence: 0,
        reason: "Données insuffisantes",
        price: 0,
        timestamp: new Date(),
      };
    }

    // Prendre plusieurs périodes pour lisser
    const lastPrice = candles[candles.length - 1].close;
    const price1minAgo = candles[candles.length - 2].close;
    const price2minAgo = candles[candles.length - 3].close;
    const price5minAgo = candles[candles.length - 6]?.close || lastPrice;

    // Calculer différents momentum
    const change1min = ((lastPrice - price1minAgo) / price1minAgo) * 100;
    const change2min = ((lastPrice - price2minAgo) / price2minAgo) * 100;
    const change5min = ((lastPrice - price5minAgo) / price5minAgo) * 100;

    // Moyenne pondérée (plus de poids au récent)
    const weightedChange =
      change1min * 0.5 + change2min * 0.3 + change5min * 0.2;

    let signal = "wait";
    let confidence = 0;
    let reason = [];

    // Seuil adaptatif basé sur la volatilité récente
    const threshold = 0.02; // 0.02% pour les tests

    if (weightedChange > threshold) {
      signal = "BUY";
      confidence = Math.min(50 + weightedChange * 200, 95);
      reason.push(`Momentum haussier: +${weightedChange.toFixed(3)}%`);
    } else if (weightedChange < -threshold) {
      signal = "SELL";
      confidence = Math.min(50 + Math.abs(weightedChange) * 200, 95);
      reason.push(`Momentum baissier: ${weightedChange.toFixed(3)}%`);
    } else {
      confidence = 30 + Math.abs(weightedChange) * 500; // Même faible, on donne une base
      reason.push(`Mouvement neutre: ${weightedChange.toFixed(3)}%`);
    }

    const result = {
      signal: signal,
      confidence: Math.min(confidence, 100),
      reason: reason.join(", "),
      price: lastPrice,
      timestamp: new Date(),
      indicators: {
        change1min,
        change2min,
        change5min,
        weightedChange,
      },
    };

    return result;
  }

  // Méthode shouldTrade() - AUSSI NÉCESSAIRE
  shouldTrade(signal) {
    if (signal.signal === "wait") return false;
    if (signal.confidence < 60) return false;

    // Éviter les trades trop rapprochés
    if (
      this.lastSignal &&
      this.lastSignal.signal === signal.signal &&
      Date.now() - this.lastSignal.timestamp < 5 * 60 * 1000
    ) {
      return false;
    }

    return true;
  }

  // Pour compatibilité avec votre code existant
  calculateSignalEV(signal, marketData) {
    return {
      metrics: {
        expectedValue: 0.1,
        successProbability: 55,
        riskRewardRatio: 1.5,
        kellyFraction: 2,
      },
      interpretation: {
        description: "Test mode",
        advice: "Position réduite",
      },
      optimalPositionSize: 50,
    };
  }

  /**
   * Calcule le stop loss optimal
   */
  calculateStopLoss(signal) {
    const atr = signal.indicators?.atr || 50; // Average True Range
    const price = signal.price;

    if (signal.signal === "BUY") {
      return price - atr * 1.5; // 1.5x ATR en dessous
    } else {
      return price + atr * 1.5; // 1.5x ATR au dessus
    }
  }

  /**
   * Calcule le take profit optimal
   */
  calculateTakeProfit(signal) {
    const atr = signal.indicators?.atr || 50;
    const price = signal.price;
    const riskRewardTarget = 2; // Ratio 1:2

    if (signal.signal === "BUY") {
      return (
        price + (price - this.calculateStopLoss(signal)) * riskRewardTarget
      );
    } else {
      return (
        price - (this.calculateStopLoss(signal) - price) * riskRewardTarget
      );
    }
  }

  /**
   * Version EV-aware de l'analyse
   */
  async analyzeWithEV(data, polymarketClient, marketConditions) {
    // Analyse de base
    const baseSignal = this.analyze(data);

    if (baseSignal.signal === "wait") {
      return baseSignal;
    }

    // Récupérer l'order book
    const orderBook = await polymarketClient.getOrderBook();
    const bookAnalysis = this.analyzeOrderBook(orderBook, baseSignal);

    // Préparer les données marché pour l'EV
    const marketData = {
      trend: this.detectTrend(data.candles),
      volatility: marketConditions?.volatility || 0.02,
      liquidity: orderBook.liquidity.total,
      spread: orderBook.spread,
      bookImbalance: bookAnalysis.confidence,
    };

    // Calculer l'EV
    const ev = this.calculateSignalEV(baseSignal, marketData);

    // Fusionner toutes les analyses
    const finalSignal = {
      ...baseSignal,
      confidence: Math.min(
        100,
        baseSignal.confidence +
          bookAnalysis.confidence +
          ev.metrics.expectedValue * 10,
      ),
      bookConfirmed: bookAnalysis.confirm,
      bookReasons: bookAnalysis.reasons,
      ev: ev,
      positionSize: ev.optimalPositionSize,
      stopLoss: ev.trade.stopLoss,
      takeProfit: ev.trade.takeProfit,
      riskReward: ev.metrics.riskRewardRatio,
      kellyPercent: ev.metrics.kellyFraction,
    };

    return finalSignal;
  }

  /**
   * Détecte la tendance générale
   */
  detectTrend(candles) {
    if (candles.length < 20) return "NEUTRAL";

    const sma20 = candles.slice(-20).reduce((sum, c) => sum + c.close, 0) / 20;
    const sma50 = candles.slice(-50).reduce((sum, c) => sum + c.close, 0) / 50;
    const lastPrice = candles[candles.length - 1].close;

    if (lastPrice > sma20 && sma20 > sma50) return "UPTREND";
    if (lastPrice < sma20 && sma20 < sma50) return "DOWNTREND";
    return "NEUTRAL";
  }

  /**
   * Récupère l'historique des EV
   */
  getEVHistory() {
    return this.evCalculator.generateEVReport();
  }

  isMarketActive() {
    const now = new Date();
    const marketEnd = new Date("2026-03-04T14:05:00-05:00"); // Heure ET

    // Calculer le temps restant en minutes
    const minutesLeft = (marketEnd - now) / (1000 * 60);

    return {
      active: minutesLeft > 0,
      minutesLeft: Math.max(0, minutesLeft),
      closingSoon: minutesLeft < 1, // Moins d'1 minute restante
    };
  }

  getCurrentPolymarketWindow() {
    const now = new Date();
    const minutes = now.getMinutes();

    // Trouver la fenêtre de 5 minutes en cours
    const windowStartMinute = Math.floor(minutes / 5) * 5;

    const windowStart = new Date(now);
    windowStart.setMinutes(windowStartMinute, 0, 0);

    const windowEnd = new Date(windowStart);
    windowEnd.setMinutes(windowStartMinute + 5, 0, 0);

    return {
      start: windowStart,
      end: windowEnd,
      remainingSeconds: (windowEnd - now) / 1000,
    };
  }
}

module.exports = MomentumStrategy;

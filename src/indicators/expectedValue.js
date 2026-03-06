class ExpectedValueCalculator {
  constructor(config) {
    this.config = config;
    this.tradeHistory = [];
    this.evHistory = [];
    this.confidenceIntervals = {
      "1h": [],
      "24h": [],
      "7d": [],
      "30d": [],
    };
  }

  /**
   * Calcule l'Expected Value pour un trade potentiel
   * @param {Object} signal - Signal de trading
   * @param {Object} marketData - Données du marché
   * @returns {Object} Analyse complète de l'EV
   */
  calculateTradeEV(signal, marketData) {
    const { entryPrice, stopLoss, takeProfit, direction, confidence } = signal;

    // Calculer les distances en %
    const riskPercent =
      direction === "BUY"
        ? ((entryPrice - stopLoss) / entryPrice) * 100
        : ((stopLoss - entryPrice) / entryPrice) * 100;

    const rewardPercent =
      direction === "BUY"
        ? ((takeProfit - entryPrice) / entryPrice) * 100
        : ((entryPrice - takeProfit) / entryPrice) * 100;

    // Calculer le ratio risk/reward
    const riskRewardRatio = rewardPercent / riskPercent;

    // Probabilité de succès basée sur plusieurs facteurs
    const successProbability = this.calculateSuccessProbability(
      signal,
      marketData,
    );

    // Expected Value = (Probabilité gain * Gain moyen) - (Probabilité perte * Perte moyenne)
    const expectedGain = (successProbability / 100) * rewardPercent;
    const expectedLoss = ((100 - successProbability) / 100) * riskPercent;
    const expectedValue = expectedGain - expectedLoss;

    // EV en points et en $
    const evPoints = expectedValue;
    const evDollars = (expectedValue / 100) * signal.positionSize;

    // Kelly Criterion pour la taille optimale
    const kellyFraction = this.calculateKellyFraction(
      successProbability / 100,
      riskRewardRatio,
    );

    // Sharpe Ratio ajusté pour ce trade
    const sharpeRatio = this.calculateTradeSharpe(
      expectedValue,
      this.getHistoricalVolatility(),
    );

    return {
      trade: {
        direction,
        entryPrice,
        stopLoss,
        takeProfit,
        positionSize: signal.positionSize,
      },
      metrics: {
        riskPercent: riskPercent.toFixed(2),
        rewardPercent: rewardPercent.toFixed(2),
        riskRewardRatio: riskRewardRatio.toFixed(2),
        successProbability: successProbability.toFixed(2),
        expectedValue: expectedValue.toFixed(4),
        expectedValuePercent: expectedValue.toFixed(2),
        expectedValueDollars: evDollars.toFixed(2),
        kellyFraction: (kellyFraction * 100).toFixed(2),
        sharpeRatio: sharpeRatio.toFixed(2),
      },
      interpretation: this.interpretEV(
        expectedValue,
        successProbability,
        riskRewardRatio,
      ),
      recommendation: this.generateRecommendation(
        expectedValue,
        kellyFraction,
        confidence,
      ),
    };
  }

  /**
   * Calcule la probabilité de succès
   */
  calculateSuccessProbability(signal, marketData) {
    let probability = signal.confidence; // Base: 50%

    // Facteur basé sur le momentum
    if (signal.momentum > 1) probability += 5;
    if (signal.momentum > 2) probability += 5;
    if (signal.momentum < -1) probability -= 5;

    // Facteur basé sur le RSI
    if (signal.rsi > 30 && signal.rsi < 70) probability += 10;
    if (signal.rsi > 70 || signal.rsi < 30) probability -= 5;

    // Facteur basé sur la tendance générale
    if (marketData.trend === "UPTREND") probability += 10;
    if (marketData.trend === "DOWNTREND") probability -= 10;

    // Facteur basé sur la volatilité
    if (marketData.volatility < 0.02) probability += 5; // Faible volatilité
    if (marketData.volatility > 0.05) probability -= 10; // Haute volatilité

    // Facteur basé sur la liquidité
    if (marketData.liquidity > 100000) probability += 5;
    if (marketData.liquidity < 50000) probability -= 10;

    // Contrainte entre 10% et 90%
    return Math.max(10, Math.min(90, probability));
  }

  /**
   * Calcule le fraction de Kelly
   */
  calculateKellyFraction(winProb, riskReward) {
    // Kelly % = (p * b - q) / b
    // p = probabilité de gain
    // q = probabilité de perte (1-p)
    // b = ratio risk/reward
    const lossProb = 1 - winProb;
    const kelly = (winProb * riskReward - lossProb) / riskReward;

    // Kelly fractionnaire (on prend 25% pour être conservateur)
    return Math.max(0, Math.min(0.25, kelly * 0.25));
  }

  /**
   * Calcule le Sharpe ratio pour ce trade
   */
  calculateTradeSharpe(expectedValue, volatility) {
    if (volatility === 0) return 0;
    const riskFreeRate = 0.02 / 252; // 2% annualisé, en daily
    return (expectedValue / 100 - riskFreeRate) / volatility;
  }

  /**
   * Interprète l'EV
   */
  interpretEV(ev, probability, riskReward) {
    if (ev > 0.5) {
      return {
        rating: "EXCELLENT",
        color: "🟢",
        description: "Valeur attendue très positive. Opportunité à saisir.",
        advice: "Position normale ou augmentée selon Kelly",
      };
    } else if (ev > 0.2) {
      return {
        rating: "GOOD",
        color: "✅",
        description:
          "Valeur attendue positive. Trade rentable sur le long terme.",
        advice: "Position normale",
      };
    } else if (ev > 0) {
      return {
        rating: "FAIR",
        color: "🟡",
        description: "Valeur attendue légèrement positive. Trade acceptable.",
        advice: "Position réduite",
      };
    } else if (ev > -0.2) {
      return {
        rating: "POOR",
        color: "🟠",
        description:
          "Valeur attendue négative. Trade perdant sur le long terme.",
        advice: "Éviter ou position très réduite",
      };
    } else {
      return {
        rating: "BAD",
        color: "🔴",
        description:
          "Valeur attendue très négative. Trade à éviter absolument.",
        advice: "NE PAS TRADER",
      };
    }
  }

  /**
   * Génère une recommandation
   */
  generateRecommendation(ev, kellyFraction, confidence) {
    if (ev <= 0) {
      return {
        action: "SKIP",
        reason: "EV négative",
        positionSize: 0,
      };
    }

    let positionMultiplier = 1;

    if (ev > 0.5) positionMultiplier = 1.5;
    else if (ev > 0.2) positionMultiplier = 1;
    else positionMultiplier = 0.5;

    // Ajuster selon la confiance
    positionMultiplier *= confidence / 50;

    return {
      action: "TRADE",
      reason: "EV positive",
      positionSize: Math.min(100, kellyFraction * 100 * positionMultiplier),
      confidence: ev > 0.3 ? "HIGH" : ev > 0.1 ? "MEDIUM" : "LOW",
    };
  }

  /**
   * Ajoute un trade à l'historique
   */
  addTradeToHistory(trade) {
    this.tradeHistory.push({
      ...trade,
      timestamp: Date.now(),
      actualEV: (trade.pnl / trade.positionSize) * 100, // EV réalisé
    });

    // Mettre à jour les intervalles de confiance
    this.updateConfidenceIntervals();
  }

  /**
   * Met à jour les intervalles de confiance
   */
  updateConfidenceIntervals() {
    const now = Date.now();
    const intervals = {
      "1h": 60 * 60 * 1000,
      "24h": 24 * 60 * 60 * 1000,
      "7d": 7 * 24 * 60 * 60 * 1000,
      "30d": 30 * 24 * 60 * 60 * 1000,
    };

    for (const [interval, ms] of Object.entries(intervals)) {
      const relevantTrades = this.tradeHistory.filter(
        (t) => now - t.timestamp < ms,
      );

      if (relevantTrades.length > 0) {
        const evs = relevantTrades.map((t) => t.actualEV);
        const mean = evs.reduce((a, b) => a + b, 0) / evs.length;
        const std = Math.sqrt(
          evs.map((ev) => Math.pow(ev - mean, 2)).reduce((a, b) => a + b, 0) /
            evs.length,
        );

        this.confidenceIntervals[interval] = {
          mean,
          std,
          upper95: mean + 1.96 * std,
          lower95: mean - 1.96 * std,
          trades: relevantTrades.length,
        };
      }
    }
  }

  /**
   * Calcule l'EV moyenne sur une période
   */
  getAverageEV(period = "24h") {
    return this.confidenceIntervals[period] || { mean: 0, trades: 0 };
  }

  /**
   * Calcule le Cumulative EV
   */
  getCumulativeEV() {
    return this.tradeHistory.reduce((sum, trade) => sum + trade.actualEV, 0);
  }

  /**
   * Vérifie si la stratégie est statistiquement significative
   */
  isStrategySignificant() {
    const ev24h = this.getAverageEV("24h");
    const ev7d = this.getAverageEV("7d");

    if (ev24h.trades < 10 || ev7d.trades < 30) {
      return {
        significant: false,
        reason: "Échantillon insuffisant",
        requiredTrades: {
          "24h": `${ev24h.trades}/10`,
          "7d": `${ev7d.trades}/30`,
        },
      };
    }

    const tStat = ev24h.mean / (ev24h.std / Math.sqrt(ev24h.trades));
    const significant = Math.abs(tStat) > 1.96; // 95% confiance

    return {
      significant,
      tStat,
      pValue: this.calculatePValue(tStat, ev24h.trades - 1),
      meanEV: ev24h.mean,
      confidence: ev24h,
    };
  }

  /**
   * Calcule la p-value approximative
   */
  calculatePValue(tStat, df) {
    // Approximation simple
    if (Math.abs(tStat) > 3.5) return 0.001;
    if (Math.abs(tStat) > 2.5) return 0.01;
    if (Math.abs(tStat) > 1.96) return 0.05;
    if (Math.abs(tStat) > 1.645) return 0.1;
    return 0.2;
  }

  /**
   * Génère un rapport complet d'EV
   */
  generateEVReport() {
    const cumulativeEV = this.getCumulativeEV();
    const avg24h = this.getAverageEV("24h");
    const avg7d = this.getAverageEV("7d");
    const significance = this.isStrategySignificant();

    const winningTrades = this.tradeHistory.filter(
      (t) => t.actualEV > 0,
    ).length;
    const totalTrades = this.tradeHistory.length;
    const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

    return {
      summary: {
        totalTrades,
        winningTrades,
        losingTrades: totalTrades - winningTrades,
        winRate: winRate.toFixed(2),
        cumulativeEV: cumulativeEV.toFixed(2),
        cumulativeEVPercent:
          totalTrades > 0 ? (cumulativeEV / totalTrades).toFixed(4) : 0,
      },
      periodAverages: {
        "24h": avg24h,
        "7d": avg7d,
        "30d": this.getAverageEV("30d"),
      },
      significance,
      nextTradeRecommendation: this.generateNextTradeRecommendation(avg24h),
      historicalData: this.tradeHistory.slice(-10), // Derniers 10 trades
    };
  }

  /**
   * Recommandation pour le prochain trade
   */
  generateNextTradeRecommendation(avgEV) {
    if (avgEV.trades < 5) {
      return {
        confidence: "LOW",
        advice: "Période d'apprentissage - trades réduits",
        multiplier: 0.25,
      };
    }

    if (avgEV.mean > 0.2 && avgEV.std < 0.5) {
      return {
        confidence: "HIGH",
        advice: "Stratégie performante et stable",
        multiplier: 1,
      };
    }

    if (avgEV.mean > 0) {
      return {
        confidence: "MEDIUM",
        advice: "Stratégie positive mais variable",
        multiplier: 0.5,
      };
    }

    return {
      confidence: "VERY_LOW",
      advice: "Stratégie non rentable - reconsidérer",
      multiplier: 0,
    };
  }
}

module.exports = ExpectedValueCalculator;

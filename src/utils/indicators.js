const technicalindicators = require("technicalindicators");

class Indicators {
  static calculateRSI(prices, period = 14) {
    return technicalindicators.RSI.calculate({
      values: prices,
      period: period,
    });
  }

  static calculateMACD(prices, fast = 12, slow = 26, signal = 9) {
    return technicalindicators.MACD.calculate({
      values: prices,
      fastPeriod: fast,
      slowPeriod: slow,
      signalPeriod: signal,
      SimpleMAOscillator: false,
      SimpleMASignal: false,
    });
  }

  static calculateMomentum(prices, period = 5) {
    const momentum = [];
    for (let i = period; i < prices.length; i++) {
      momentum.push({
        value: ((prices[i] - prices[i - period]) / prices[i - period]) * 100,
        direction: prices[i] > prices[i - period] ? "up" : "down",
      });
    }
    return momentum;
  }

  static calculateBollingerBands(prices, period = 20, stdDev = 2) {
    return technicalindicators.BollingerBands.calculate({
      values: prices,
      period: period,
      stdDev: stdDev,
    });
  }

  static calculateVolumeProfile(volumes, prices, period = 20) {
    // VWAP calculation
    let cumulativeVWAP = 0;
    let cumulativeVolume = 0;

    for (let i = 0; i < period && i < prices.length; i++) {
      cumulativeVWAP += prices[i] * volumes[i];
      cumulativeVolume += volumes[i];
    }

    return cumulativeVolume > 0 ? cumulativeVWAP / cumulativeVolume : 0;
  }
}

module.exports = Indicators;

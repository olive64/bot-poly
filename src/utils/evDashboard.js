const Table = require("cli-table3");
require("colors");

class EVDashboard {
  constructor(evCalculator) {
    this.evCalculator = evCalculator;
    this.updateInterval = null;
  }

  start(interval = 5000) {
    console.log(
      "\n📊 Dashboard EV démarré - Mise à jour toutes les 5 secondes\n".cyan,
    );
    this.updateInterval = setInterval(() => this.display(), interval);
  }

  stop() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
  }

  display() {
    console.clear();
    const report = this.evCalculator.generateEVReport();
    const lastTrade = report.historicalData[report.historicalData.length - 1];

    // En-tête
    console.log("╔" + "═".repeat(58) + "╗");
    console.log("║" + " 📊 DASHBOARD EXPECTED VALUE".padEnd(58) + "║".magenta);
    console.log("╠" + "═".repeat(58) + "╣");

    // Métriques principales
    console.log("║" + " 📈 MÉTRIQUES PRINCIPALES".padEnd(58) + "║".cyan);
    console.log(
      "║" + `    Trades: ${report.summary.totalTrades}`.padEnd(58) + "║",
    );
    console.log(
      "║" + `    Win Rate: ${report.summary.winRate}%`.padEnd(58) + "║",
    );
    console.log(
      "║" + `    EV Cumulé: ${report.summary.cumulativeEV}%`.padEnd(58) + "║",
    );
    console.log(
      "║" +
        `    EV Moyen: ${report.summary.cumulativeEVPercent}%`.padEnd(58) +
        "║",
    );

    // Graphique EV
    console.log("╠" + "═".repeat(58) + "╣");
    console.log("║" + " 📊 ÉVOLUTION EV".padEnd(58) + "║".cyan);

    const evHistory = report.historicalData.slice(-20);
    if (evHistory.length > 0) {
      const maxEV = Math.max(...evHistory.map((t) => Math.abs(t.actualEV)));
      evHistory.forEach((trade, i) => {
        const barLength = Math.floor((Math.abs(trade.actualEV) / maxEV) * 30);
        const bar = "█".repeat(barLength);
        const color = trade.actualEV > 0 ? "green" : "red";
        console.log(
          `║ ${(i + 1).toString().padStart(2)} | ${trade.actualEV > 0 ? "+" : ""}${trade.actualEV.toFixed(2)}% ${bar[color]}`.padEnd(
            58,
          ) + "║",
        );
      });
    }

    // Intervalles de confiance
    console.log("╠" + "═".repeat(58) + "╣");
    console.log(
      "║" + " 📅 INTERVALLES DE CONFIANCE (95%)".padEnd(58) + "║".cyan,
    );

    const periods = [
      { name: "1h", data: report.periodAverages["24h"] },
      { name: "24h", data: report.periodAverages["24h"] },
      { name: "7d", data: report.periodAverages["7d"] },
    ];

    periods.forEach((period) => {
      if (period.data.trades > 0) {
        const lower = period.data.lower95.toFixed(2);
        const upper = period.data.upper95.toFixed(2);
        const mean = period.data.mean.toFixed(2);
        console.log(
          `║ ${period.name.padEnd(4)} | [${lower}%, ${upper}%] μ=${mean}% (n=${period.data.trades})`.padEnd(
            58,
          ) + "║",
        );
      }
    });

    // Dernier trade
    if (lastTrade) {
      console.log("╠" + "═".repeat(58) + "╣");
      console.log("║" + " 🔄 DERNIER TRADE".padEnd(58) + "║".cyan);
      const direction = lastTrade.direction === "BUY" ? "🔼" : "🔽";
      const evColor = lastTrade.actualEV > 0 ? "green" : "red";
      console.log(
        `║ ${direction} ${lastTrade.direction} | EV: ${lastTrade.actualEV > 0 ? "+" : ""}${lastTrade.actualEV.toFixed(2)}%`.padEnd(
          58,
        ) + "║"[evColor],
      );
    }

    // Recommandation
    console.log("╠" + "═".repeat(58) + "╣");
    console.log("║" + " 🎯 RECOMMANDATION".padEnd(58) + "║".cyan);
    const rec = report.nextTradeRecommendation;
    const confidenceColor =
      rec.confidence === "HIGH"
        ? "green"
        : rec.confidence === "MEDIUM"
          ? "yellow"
          : "red";
    console.log(
      `║ Confiance: ${rec.confidence}`.padEnd(58) + "║"[confidenceColor],
    );
    console.log(`║ Conseil: ${rec.advice}`.padEnd(58) + "║");
    console.log(`║ Multiplicateur: ${rec.multiplier}x`.padEnd(58) + "║");

    console.log("╚" + "═".repeat(58) + "╝");
  }
}

module.exports = EVDashboard;

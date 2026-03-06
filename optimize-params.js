const BinanceClient = require("./src/exchanges/binance");
const MomentumStrategy = require("./src/strategies/momentum");
const BacktestEngine = require("./src/backtest/engine");

async function optimizeParameters() {
  console.log("🔍 OPTIMISATION DES PARAMÈTRES\n");

  const binance = new BinanceClient(true);

  // Grille de paramètres à tester
  const paramGrid = {
    stopLoss: [1, 1.5, 2, 2.5, 3],
    takeProfit: [2, 2.5, 3, 3.5, 4],
    confidenceThreshold: [40, 50, 60, 70],
    riskPerTrade: [1, 2, 3, 5],
  };

  let bestResult = { pnl: -Infinity };
  let totalTests = 0;

  // Tester toutes les combinaisons
  for (const sl of paramGrid.stopLoss) {
    for (const tp of paramGrid.takeProfit) {
      for (const conf of paramGrid.confidenceThreshold) {
        for (const risk of paramGrid.riskPerTrade) {
          // Configurer la stratégie avec ces paramètres
          const strategy = new MomentumStrategy({
            confidenceThreshold: conf,
            stopLossPercent: sl,
            takeProfitPercent: tp,
          });

          const backtest = new BacktestEngine(strategy, binance);

          // Lancer le backtest
          const results = await backtest.run(500, 30);

          const pnlPercent = ((results.finalCapital - 500) / 500) * 100;

          console.log(
            `SL:${sl}% TP:${tp}% Conf:${conf} Risk:${risk}% → P&L: ${pnlPercent.toFixed(2)}%`,
          );

          if (pnlPercent > bestResult.pnl) {
            bestResult = {
              pnl: pnlPercent,
              sl,
              tp,
              conf,
              risk,
              trades: results.totalTrades,
              sharpe: results.sharpeRatio,
            };
          }

          totalTests++;
        }
      }
    }
  }

  console.log("\n" + "=".repeat(50));
  console.log("🏆 MEILLEURE COMBINAISON TROUVÉE");
  console.log("=".repeat(50));
  console.log(`Stop Loss: ${bestResult.sl}%`);
  console.log(`Take Profit: ${bestResult.tp}%`);
  console.log(`Seuil confiance: ${bestResult.conf}`);
  console.log(`Risque par trade: ${bestResult.risk}%`);
  console.log(`P&L: +${bestResult.pnl.toFixed(2)}%`);
  console.log(`Trades: ${bestResult.trades}`);
  console.log(`Sharpe: ${bestResult.sharpe.toFixed(2)}`);
}

optimizeParameters();

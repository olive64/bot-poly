const BinanceClient = require("./src/exchanges/binance");
const MomentumStrategy = require("./src/strategies/momentum");
const BacktestEngine = require("./src/backtest/engine");

async function backtest30Days() {
  console.log("📊 BACKTEST 30 JOURS - BTC 5min\n");

  const binance = new BinanceClient(true);
  const strategy = new MomentumStrategy();
  const backtest = new BacktestEngine(strategy, binance);

  // Lancer le backtest sur 30 jours
  const results = await backtest.run(500, 30);

  // Afficher un résumé
  console.log("\n" + "=".repeat(60));
  console.log("📈 RÉSUMÉ 30 JOURS".cyan.bold);
  console.log("=".repeat(60));

  const totalReturn = (
    ((results.finalCapital - results.initialCapital) / results.initialCapital) *
    100
  ).toFixed(2);
  console.log(`Rendement total: ${totalReturn}%`);
  console.log(`Trades/jour: ${(results.totalTrades / 30).toFixed(1)}`);
  console.log(
    `Profit moyen/trade: $${(results.totalPnL / results.totalTrades).toFixed(2)}`,
  );

  // Calcul du max drawdown (version simplifiée)
  let peak = results.initialCapital;
  let maxDrawdown = 0;
  let capital = results.initialCapital;

  results.trades.forEach((trade) => {
    capital += trade.pnl;
    if (capital > peak) peak = capital;
    const drawdown = ((peak - capital) / peak) * 100;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
  });

  console.log(`Max Drawdown: ${maxDrawdown.toFixed(2)}%`);
}

backtest30Days();

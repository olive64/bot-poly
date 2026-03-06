const BinanceClient = require("./src/exchanges/binance");
const PolymarketClient = require("./src/polymarket/client");
const config = require("./src/config");

async function testFixes() {
  console.log("🔍 Test des corrections...\n");

  // Test Binance
  console.log("📊 Test Binance:");
  const binance = new BinanceClient(true);
  try {
    const candles = await binance.getCandles("BTC/USDT", "5m", 5);
    console.log(`   ✅ Candles récupérées: ${candles.length}`);
    if (candles.length > 0) {
      console.log(`   📈 Dernier prix: $${candles[candles.length - 1].close}`);
    }
  } catch (error) {
    console.log(`   ❌ Erreur: ${error.message}`);
  }

  // Test Polymarket
  console.log("\n📊 Test Polymarket:");
  const polymarket = new PolymarketClient();
  try {
    const liquidity = await polymarket.getMarketLiquidity();
    console.log(`   ✅ Liquidité récupérée:`);
    console.log(`      Total: $${liquidity.totalLiquidity}`);
    console.log(`      Spread: ${liquidity.spread.toFixed(2)}%`);
  } catch (error) {
    console.log(`   ❌ Erreur: ${error.message}`);
  }
}

testFixes();

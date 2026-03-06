const PolymarketClient = require("./src/polymarket/client");
const config = require("./src/config");

async function testPrice() {
  const client = new PolymarketClient();
  const marketId = config.polymarket.marketId;

  console.log("🔍 Test récupération prix Polymarket...\n");

  // Tester getMarketPrices
  const prices = await client.getMarketPrices(marketId);
  if (prices) {
    console.log("✅ Prix récupérés:");
    console.log(`   UP: ${(prices.up * 100).toFixed(1)}¢`);
    console.log(`   DOWN: ${(prices.down * 100).toFixed(1)}¢`);
    console.log(`   Spread: ${(prices.spread * 100).toFixed(1)}¢`);
  } else {
    console.log("❌ Échec récupération prix");
  }

  // Tester getCurrentPrice pour chaque côté
  const upPrice = await client.getCurrentPrice(marketId, "BUY");
  const downPrice = await client.getCurrentPrice(marketId, "SELL");

  console.log("\n📊 Prix individuels:");
  console.log(`   UP (BUY): ${upPrice ? (upPrice * 100).toFixed(1) : "N/A"}¢`);
  console.log(
    `   DOWN (SELL): ${downPrice ? (downPrice * 100).toFixed(1) : "N/A"}¢`,
  );
}

testPrice();

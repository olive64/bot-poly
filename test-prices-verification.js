// test-prices-verification.js
const axios = require("axios");

async function verifyPrices() {
  const marketId = "1494322";

  const response = await axios.get(
    `https://gamma-api.polymarket.com/markets/${marketId}`,
  );
  const market = response.data;

  console.log("📊 VÉRIFICATION DES PRIX:\n");
  console.log(
    `bestBid: ${market.bestBid}¢ (${(market.bestBid * 100).toFixed(1)}%)`,
  );
  console.log(
    `bestAsk: ${market.bestAsk}¢ (${(market.bestAsk * 100).toFixed(1)}%)`,
  );
  console.log(`lastTradePrice: ${market.lastTradePrice}¢`);
  console.log(`\n💰 Prix réels pour trading:`);
  console.log(`Acheter UP: ${(market.bestAsk * 100).toFixed(1)}¢`);
  console.log(`Acheter DOWN: ${((1 - market.bestBid) * 100).toFixed(1)}¢`);
}

verifyPrices();

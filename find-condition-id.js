const axios = require("axios");

async function findConditionId() {
  const marketId = 1494322;

  try {
    // Récupérer tous les détails du marché
    const response = await axios.get(
      "https://gamma-api.polymarket.com/markets",
      {
        params: {
          id: marketId,
          limit: 1,
        },
      },
    );

    if (response.data && response.data.length > 0) {
      const market = response.data[0];
      console.log("✅ Détails complets du marché:");
      console.log("ID:", market.id);
      console.log("Condition ID:", market.condition_id);
      console.log("Token ID:", market.token_id);
      console.log("Question:", market.question);

      if (market.condition_id) {
        console.log("\n👉 À mettre dans .env:");
        console.log(`BTC_USD_MARKET_ID=${market.condition_id}`);
      }
    }
  } catch (error) {
    console.error("Erreur:", error.message);
  }
}

findConditionId();

// test-price-structure.js
const axios = require("axios");

async function analyzeMarket() {
  const marketId = "1494322";

  try {
    const response = await axios.get(
      `https://gamma-api.polymarket.com/markets/${marketId}`,
    );
    const market = response.data;

    console.log("📊 STRUCTURE COMPLÈTE DU MARCHÉ:\n");
    console.log("Clés disponibles:", Object.keys(market));
    console.log("\n--- DÉTAILS ---\n");

    // Afficher tous les champs un par un
    for (const [key, value] of Object.entries(market)) {
      console.log(`${key}:`, value);
    }

    // Chercher spécifiquement les prix
    console.log("\n🔍 RECHERCHE DES PRIX:\n");

    const possiblePriceFields = [
      "price",
      "best_ask",
      "best_bid",
      "last_price",
      "current_price",
      "probability",
    ];
    possiblePriceFields.forEach((field) => {
      if (market[field] !== undefined) {
        console.log(`✅ ${field}:`, market[field]);
      }
    });

    // Vérifier les outcomes
    if (market.outcomes) {
      console.log("\n📊 OUTCOMES:");
      console.log(market.outcomes);
    }

    if (market.outcome_prices) {
      console.log("\n💰 OUTCOME PRICES:");
      console.log(market.outcome_prices);
    }
  } catch (error) {
    console.error("Erreur:", error.message);
  }
}

analyzeMarket();

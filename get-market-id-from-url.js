const axios = require("axios");

async function getFormattedMarketId() {
  // Le slug de votre marché
  const slug = "btc-updown-5m-1772650800";

  try {
    // Récupérer via l'API Gamma
    const response = await axios.get(
      "https://gamma-api.polymarket.com/markets",
      {
        params: {
          slug: slug,
          limit: 1,
        },
      },
    );

    if (response.data && response.data.length > 0) {
      const market = response.data[0];
      console.log("✅ Marché trouvé !\n");
      console.log("📊 Informations complètes :");
      console.log("Question:", market.question);
      console.log("ID (numérique):", market.id);
      console.log("Condition ID (hex):", market.condition_id);
      console.log("Token ID:", market.token_id);
      console.log("Date fin:", market.end_date_iso);

      // Tests des différents formats
      console.log("\n🔍 Formats d'ID à tester :");
      console.log("1. ID numérique:", market.id);
      console.log("2. Condition ID:", market.condition_id);
      console.log("3. Token ID:", market.token_id);

      // Recommandation
      console.log("\n👉 À mettre dans .env :");
      console.log(`BTC_USD_MARKET_ID=${market.condition_id || market.id}`);
    } else {
      console.log("❌ Marché non trouvé");
    }
  } catch (error) {
    console.error("Erreur:", error.message);
  }
}

getFormattedMarketId();

const axios = require("axios");

async function getMarketId() {
  try {
    // Requête la plus simple possible
    const response = await axios.get(
      "https://gamma-api.polymarket.com/markets",
      {
        params: {
          limit: 5, // Seul paramètre obligatoire
        },
      },
    );

    console.log("✅ Marchés trouvés :\n");
    response.data.forEach((market, i) => {
      console.log(`${i + 1}. ${market.question || "Question inconnue"}`);
      console.log(`   ID: ${market.id}`);
      console.log(`   Condition ID: ${market.condition_id}`);
      console.log("---");
    });
  } catch (error) {
    console.error("❌ Erreur:", error.message);
  }
}

getMarketId();

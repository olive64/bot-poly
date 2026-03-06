// test-find-market.js
const axios = require("axios");

async function findMarket() {
  // Le slug de votre marché (d'après l'URL)
  const slug = "btc-updown-5m-1772650800";

  try {
    // Chercher par slug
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
      console.log("✅ Marché trouvé par slug !");
      console.log("ID:", market.id);
      console.log("Question:", market.question);
      console.log("Condition ID:", market.condition_id);
      console.log("Token ID:", market.token_id);
      console.log("Prix actuel:", market.price);
    } else {
      console.log("❌ Marché non trouvé par slug");

      // Fallback: chercher tous les marchés BTC récents
      const allMarkets = await axios.get(
        "https://gamma-api.polymarket.com/markets",
        {
          params: {
            limit: 50,
            active: true,
            tag: "BTC",
          },
        },
      );

      console.log("\n📊 Marchés BTC trouvés:");
      allMarkets.data.slice(0, 10).forEach((m, i) => {
        if (m.question?.includes("Bitcoin") || m.question?.includes("BTC")) {
          console.log(`${i + 1}. ${m.question}`);
          console.log(`   ID: ${m.id}`);
          console.log(`   Prix: ${m.price}`);
          console.log("---");
        }
      });
    }
  } catch (error) {
    console.error("Erreur:", error.message);
  }
}

findMarket();

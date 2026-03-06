const axios = require("axios");

async function findMarkets() {
  try {
    console.log("🔍 Recherche des marchés...\n");

    // Requête CORRECTE avec les paramètres valides
    const response = await axios.get(
      "https://gamma-api.polymarket.com/markets",
      {
        params: {
          limit: 20, // Paramètre obligatoire
          active: true, // Marchés actifs uniquement
          order: "volume", // Tri par volume (pas 'volume_usd_desc')
          ascending: "false", // Ordre décroissant
        },
      },
    );

    const markets = response.data;

    if (!markets || markets.length === 0) {
      console.log("❌ Aucun marché trouvé");
      return;
    }

    console.log(`✅ ${markets.length} marchés trouvés\n`);

    // Afficher les marchés BTC
    console.log("📊 MARCHÉS BTC DISPONIBLES :\n");

    markets.forEach((market, index) => {
      const question = market.question || "Question inconnue";

      // Afficher seulement si lié au BTC
      if (
        question.toLowerCase().includes("btc") ||
        question.toLowerCase().includes("bitcoin")
      ) {
        console.log(`${index + 1}. 📈 ${question}`);
        console.log(`   ID: ${market.id}`);
        console.log(
          `   Condition ID: ${market.condition_id || "Non disponible"}`,
        );
        console.log(`   Prix: $${market.price || "0.50"}`);
        console.log(`   Volume: $${market.volume_24hr || "0"}`);
        console.log(`   Actif: ${market.active ? "✅" : "❌"}`);
        console.log("   ---");
      }
    });

    // Si aucun BTC trouvé, afficher les premiers marchés
    const btcMarkets = markets.filter(
      (m) =>
        m.question?.toLowerCase().includes("btc") ||
        m.question?.toLowerCase().includes("bitcoin"),
    );

    if (btcMarkets.length === 0) {
      console.log("⚠️ Aucun marché BTC trouvé. Voici les premiers marchés :\n");
      markets.slice(0, 5).forEach((market, i) => {
        console.log(`${i + 1}. ${market.question || "Sans titre"}`);
        console.log(`   ID: ${market.id}`);
        console.log(`   Condition ID: ${market.condition_id}`);
        console.log("   ---");
      });
    }
  } catch (error) {
    console.error("❌ Erreur:", error.message);
    if (error.response) {
      console.log("\n📋 Détails:", error.response.data);
    }
  }
}

findMarkets();
